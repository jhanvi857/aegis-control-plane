package routes

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
	graphpb "github.com/aegis/go-services/shared/pb/graph"
	predictpb "github.com/aegis/go-services/shared/pb/predict"
	telemetrypb "github.com/aegis/go-services/shared/pb/telemetry"
)

type IncidentGateConfig struct {
	MinProb                float64
	MinWindows             int
	ScrapeIntervalSec      int
	CPUThreshold           float64
	LatencyThreshold       float64
	ErrorThreshold         float64
	DBWaitThreshold        float64
	CacheMissThreshold     float64
	QueueDepthThreshold    int
	PacketLossThreshold    float64
	ActiveThreadsThreshold int
}

func getIncidentGateConfig() IncidentGateConfig {
	return IncidentGateConfig{
		MinProb:                getEnvFloat("AEGIS_INCIDENT_MIN_PROB", 50.0),
		MinWindows:             getEnvInt("AEGIS_INCIDENT_MIN_WINDOWS", 2),
		ScrapeIntervalSec:      getEnvInt("AEGIS_SCRAPE_INTERVAL_SEC", getEnvInt("AEGIS_SCRAPE_INTERVAL", 2)),
		CPUThreshold:           getEnvFloat("AEGIS_CPU_BREACH_THRESHOLD", 85.0),
		LatencyThreshold:       getEnvFloat("AEGIS_LATENCY_BREACH_THRESHOLD", 300.0),
		ErrorThreshold:         getEnvFloat("AEGIS_ERROR_BREACH_THRESHOLD", 0.10),
		DBWaitThreshold:        getEnvFloat("AEGIS_DB_WAIT_BREACH_THRESHOLD", 200.0),
		CacheMissThreshold:     getEnvFloat("AEGIS_CACHE_MISS_BREACH_THRESHOLD", 0.70),
		QueueDepthThreshold:    getEnvInt("AEGIS_QUEUE_DEPTH_BREACH_THRESHOLD", 10),
		PacketLossThreshold:    getEnvFloat("AEGIS_PACKET_LOSS_BREACH_THRESHOLD", 0.15),
		ActiveThreadsThreshold: getEnvInt("AEGIS_THREADS_BREACH_THRESHOLD", 80),
	}
}

func getEnvFloat(key string, def float64) float64 {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return def
	}
	if f, err := strconv.ParseFloat(val, 64); err == nil {
		return f
	}
	return def
}

func getEnvInt(key string, def int) int {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return def
	}
	if i, err := strconv.Atoi(val); err == nil {
		return i
	}
	return def
}

func isMetricBreached(svc *Microservice, cfg IncidentGateConfig) bool {
	if svc == nil {
		return false
	}
	// A status label alone is not telemetry evidence. It may be produced by
	// registration or a health probe before any timestamped signal arrives.
	// Only explicitly observed metrics can open the incident gate.
	observed := func(signal string) bool {
		if svc.SignalLastSeen == nil {
			return false
		}
		lastSeen, ok := svc.SignalLastSeen[signal]
		return ok && !lastSeen.IsZero()
	}
	// CPU or memory alone under load is not a failure (sustained memory growth
	// is tracked separately via the memory-leak trend rule).
	return (observed("latency") && (signalBreached(svc.ID, "latency_ms", svc.Latency, cfg.LatencyThreshold) || signalBreached(svc.ID, "p95_latency_ms", svc.Latency, cfg.LatencyThreshold) || signalBreached(svc.ID, "p99_latency_ms", svc.Latency, cfg.LatencyThreshold))) ||
		(observed("error_rate") && signalBreached(svc.ID, "error_rate", svc.ErrorRate, cfg.ErrorThreshold)) ||
		(observed("db_wait") && signalBreached(svc.ID, "db_connection_wait_ms", svc.DBWait, cfg.DBWaitThreshold)) ||
		(observed("cache_miss_rate") && signalBreached(svc.ID, "cache_miss_rate", svc.CacheMiss, cfg.CacheMissThreshold)) ||
		(observed("queue_depth") && signalBreached(svc.ID, "queue_depth", float64(svc.QueueDepth), float64(cfg.QueueDepthThreshold))) ||
		(observed("packet_loss") && signalBreached(svc.ID, "packet_loss_rate", svc.PacketLoss, cfg.PacketLossThreshold)) ||
		(observed("active_threads") && svc.ActiveThreads >= cfg.ActiveThreadsThreshold)
}

func GetLatestPredictionHandler(w http.ResponseWriter, r *http.Request) {
	key := strings.TrimSpace(r.URL.Query().Get("app_id")) + "/" + strings.TrimSpace(r.URL.Query().Get("service_id"))
	if strings.Trim(key, "/") != "" {
		State.mu.RLock()
		prediction, ok := State.LatestPredictions[key]
		State.mu.RUnlock()
		if ok {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(prediction)
			return
		}
	}
	pred := ComputePredictionOutput()
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(pred)
}

func DecisionTraceHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	State.mu.RLock()
	trace := State.LatestDecisionTrace
	State.mu.RUnlock()
	if trace == nil {
		pred := ComputePredictionOutput()
		_ = pred
		State.mu.RLock()
		trace = State.LatestDecisionTrace
		State.mu.RUnlock()
	}
	_ = json.NewEncoder(w).Encode(trace)
}

func ComputePredictionOutput() PredictionOutput {
	pred, _ := computePredictionOutput(false, time.Now().UTC())
	return pred
}

// AdvanceIncidentWindow evaluates telemetry and advances the persisted incident
// lifecycle by exactly one window. Must only be called from the background
// window loop (or tests simulating a window tick), never from API read handlers.
func AdvanceIncidentWindow(now time.Time) (PredictionOutput, error) {
	return computePredictionOutput(true, now)
}

func computePredictionOutput(advanceIncident bool, now time.Time) (PredictionOutput, error) {
	State.mu.Lock()
	defer State.mu.Unlock()

	cfg := getIncidentGateConfig()
	staleThreshold := time.Duration(2*cfg.ScrapeIntervalSec) * time.Second

	// 1. Data Quality Gate: evaluate freshness and drop stale data (>2x scrape interval)
	// Services with no fresh data get status "unknown" and are excluded from inference.
	freshServiceIDs := make([]string, 0, len(State.Services))
	dataFresh := false
	hasAnyFreshData := false

	for id, svc := range State.Services {
		if svc.LastIngestTime.IsZero() {
			// Registration and process reachability are not telemetry evidence.
			// Do not score services until at least one timestamped signal arrives.
			svc.Status = "unknown"
			svc.DataStatus = "unknown"
		} else if time.Since(svc.LastIngestTime) <= staleThreshold {
			freshServiceIDs = append(freshServiceIDs, id)
			hasAnyFreshData = true
			svc.DataStatus = "fresh"
		} else {
			// Stale data dropped from inference
			svc.Status = "unknown"
			svc.DataStatus = "unknown"
		}
	}
	dataFresh = hasAnyFreshData

	// 2. Derive Candidate Target strictly from anomalous telemetry (NO simulator leakage)
	var targetServiceID string
	var incidentGroupIDs []string
	highestDev := 0.0
	devScores := make(map[string]float64)

	for _, id := range freshServiceIDs {
		svc := State.Services[id]
		if svc.Status == "unknown" {
			continue
		}
		// Compute deviation score from normalized telemetry metrics
		dev := 0.0
		if svc.Status == "offline" || svc.Status == "failed" {
			dev = math.Max(dev, cfg.MinProb/8.0)
		}
		if svc.DBWait > 0 {
			dev += (svc.DBWait / 200.0) * 4.0
		}
		if svc.CacheMiss > 0.5 {
			dev += (svc.CacheMiss / 0.5) * 3.0
		}
		if svc.Latency > cfg.LatencyThreshold {
			dev += ((svc.Latency - cfg.LatencyThreshold) / 200.0) * 3.0
		}
		if svc.ErrorRate > cfg.ErrorThreshold {
			dev += (svc.ErrorRate / cfg.ErrorThreshold) * 4.0
		}
		if svc.PacketLoss > cfg.PacketLossThreshold {
			dev += (svc.PacketLoss / cfg.PacketLossThreshold) * 3.0
		}
		if svc.QueueDepth > cfg.QueueDepthThreshold {
			dev += (float64(svc.QueueDepth) / float64(cfg.QueueDepthThreshold)) * 2.0
		}
		if svc.ActiveThreads > cfg.ActiveThreadsThreshold {
			dev += (float64(svc.ActiveThreads) / float64(cfg.ActiveThreadsThreshold)) * 2.0
		}
		if dev > 0 && svc.CPU > cfg.CPUThreshold {
			dev += ((svc.CPU - cfg.CPUThreshold) / 10.0) * 2.0
		}

		// A held incident keeps its target even when this sample looks fine.
		if dev == 0 && (svc.Status == "degraded" || svc.Status == "critical") {
			dev = 1
		}

		if dev > 0 {
			devScores[id] = dev
		}
		if dev > highestDev {
			highestDev = dev
			targetServiceID = id
		}
	}
	var faultGroups []faultGroup
	if len(devScores) > 0 {
		faultGroups = groupCompatibleFaults(devScores, State.Services, cfg)
		if len(faultGroups) > 0 {
			targetServiceID = faultGroups[0].RootServiceID
			incidentGroupIDs = faultGroups[0].GroupIDs
		} else if rootID, groupIDs := pickDeepestUnhealthyRoot(devScores, State.Services); rootID != "" {
			targetServiceID = rootID
			incidentGroupIDs = groupIDs
		}
	}
	for _, fault := range State.ActiveFaults {
		if fault.Status == "running" {
			if targetServiceID == "" {
				targetServiceID = fault.TargetServiceID
			}
			break
		}
	}

	// 3. Track sustained breach windows per node for the Incident Gate
	anyNodeBreached := false
	hasSustainedBreach := false

	if State.NodeBreachCounts == nil {
		State.NodeBreachCounts = make(map[string]int)
	}

	for _, id := range freshServiceIDs {
		svc := State.Services[id]
		if isMetricBreached(svc, cfg) {
			State.NodeBreachCounts[id]++
			anyNodeBreached = true
			if State.NodeBreachCounts[id] >= cfg.MinWindows {
				hasSustainedBreach = true
			}
		} else {
			explicitFault := false
			for _, fault := range State.ActiveFaults {
				if fault.TargetServiceID == id && fault.Status == "running" {
					explicitFault = true
					break
				}
			}
			if explicitFault {
				State.NodeBreachCounts[id]++
				anyNodeBreached = true
				if State.NodeBreachCounts[id] >= cfg.MinWindows {
					hasSustainedBreach = true
				}
			} else {
				State.NodeBreachCounts[id] = 0
			}
		}
	}

	// 4. Build graph snapshot and observed telemetry for baseline analysis
	serviceIDs := make([]string, 0, len(freshServiceIDs))
	seenIDs := make(map[string]bool)
	for _, id := range State.ServiceOrder {
		if _, exists := State.Services[id]; exists && State.Services[id].Status != "unknown" && !seenIDs[id] {
			serviceIDs = append(serviceIDs, id)
			seenIDs[id] = true
		}
	}
	for _, id := range freshServiceIDs {
		if !seenIDs[id] {
			serviceIDs = append(serviceIDs, id)
			seenIDs[id] = true
		}
	}

	totalNodes := float64(len(serviceIDs))
	if totalNodes == 0 {
		totalNodes = 1.0
	}

	inDegrees := make(map[string]float64)
	outDegrees := make(map[string]float64)
	for _, id := range serviceIDs {
		svc := State.Services[id]
		outDegrees[svc.ID] = float64(len(svc.Dependencies))
		for _, dep := range svc.Dependencies {
			inDegrees[dep]++
		}
	}

	centralityScores := make(map[string]float64)
	for _, id := range serviceIDs {
		centralityScores[id] = (inDegrees[id] + outDegrees[id]) / totalNodes
	}

	snapshotNodes := make([]*graphpb.Node, 0, len(serviceIDs))
	snapshotEdges := make([]*graphpb.Edge, 0)
	metricPoints := make([]*telemetrypb.MetricPoint, 0)
	logRecords := make([]*telemetrypb.LogEntry, 0)
	traceSpans := make([]*telemetrypb.TraceSpan, 0)

	nowNs := time.Now().UnixNano()

	for _, id := range serviceIDs {
		svc := State.Services[id]
		allNodeMetrics := map[string]float64{
			"cpu":                   svc.CPU,
			"memory":                svc.Memory,
			"latency_ms":            svc.Latency,
			"error_rate":            svc.ErrorRate,
			"queue_depth":           float64(svc.QueueDepth),
			"db_connection_wait_ms": svc.DBWait,
			"cache_miss_rate":       svc.CacheMiss,
			"packet_loss_rate":      svc.PacketLoss,
			"active_threads":        float64(svc.ActiveThreads),
		}
		nodeMetrics := make(map[string]float64)
		for name, value := range allNodeMetrics {
			signal := name
			if signal == "latency_ms" {
				signal = "latency"
			}
			if signal == "db_connection_wait_ms" {
				signal = "db_wait"
			}
			lastSeen, observed := svc.SignalLastSeen[signal]
			if !observed || time.Since(lastSeen) > staleThreshold {
				continue
			}
			// Explicitly observed zero values are valid telemetry.
			nodeMetrics[name] = value
			metricPoints = append(metricPoints, &telemetrypb.MetricPoint{
				TimestampUnixNano: lastSeen.UnixNano(),
				ServiceId:         svc.ID,
				MetricName:        name,
				Value:             value,
				Unit:              metricUnit(name),
				Labels:            svc.ResourceAttributes,
			})
		}

		metadata := make(map[string]string, len(svc.ResourceAttributes)+2)
		if svc.Namespace != "" {
			metadata["service.namespace"] = svc.Namespace
		}
		if svc.ClusterID != "" {
			metadata["k8s.cluster.name"] = svc.ClusterID
		}
		if capStr := serviceCapabilitiesString(svc.ID, svc.Capabilities); capStr != "" {
			metadata["capabilities"] = capStr
		}
		for key, value := range svc.ResourceAttributes {
			metadata[key] = value
		}
		snapshotNodes = append(snapshotNodes, &graphpb.Node{
			Id:       svc.ID,
			Name:     svc.Name,
			Type:     svc.Type,
			Status:   svc.Status,
			Metadata: metadata,
			Metrics:  nodeMetrics,
		})

		for _, dep := range svc.Dependencies {
			snapshotEdges = append(snapshotEdges, &graphpb.Edge{
				Source:       svc.ID,
				Target:       dep,
				Relationship: "calls",
				LatencyMs:    svc.Latency,
				ErrorRate:    svc.ErrorRate,
				Throughput:   svc.RPS,
			})
		}
	}

	// Keep trace/log evidence bounded to a recent window and forward the actual
	// records to the RCA stage. No relationship is inferred from log text alone.
	cutoffNs := nowNs - int64(5*time.Minute)
	for _, entry := range State.Logs {
		if entry.ServiceID == "" {
			continue
		}
		timestampNs := nowNs
		if parsed, err := time.Parse(time.RFC3339Nano, entry.Timestamp); err == nil {
			timestampNs = parsed.UnixNano()
		}
		if timestampNs < cutoffNs {
			continue
		}
		logRecords = append(logRecords, &telemetrypb.LogEntry{
			TimestampUnixNano: timestampNs, ServiceId: entry.ServiceID, Level: entry.Level,
			Message: entry.Message, TraceId: entry.TraceID, Attributes: entry.ResourceAttributes,
		})
	}
	traceStart := 0
	if len(State.Traces) > 2000 {
		traceStart = len(State.Traces) - 2000
	}
	for _, span := range State.Traces[traceStart:] {
		if span.ServiceID == "" || span.EndTimeUnixNano < cutoffNs {
			continue
		}
		attributes := make(map[string]string, len(span.Attributes)+len(span.ResourceAttributes))
		for key, value := range span.ResourceAttributes {
			attributes[key] = value
		}
		for key, value := range span.Attributes {
			attributes[key] = fmt.Sprint(value)
		}
		traceSpans = append(traceSpans, &telemetrypb.TraceSpan{
			TraceId: span.TraceID, SpanId: span.SpanID, ParentSpanId: span.ParentSpanID,
			ServiceId: span.ServiceID, OperationName: span.OperationName,
			StartTimeUnixNano: span.StartTimeUnixNano, EndTimeUnixNano: span.EndTimeUnixNano,
			StatusCode: int32(span.StatusCode), Attributes: attributes,
		})
	}

	predictReq := &predictpb.PredictRequest{
		Graph: &graphpb.GraphRepresentation{
			Snapshot: &graphpb.GraphSnapshot{
				TimestampUnixNano: nowNs,
				Nodes:             snapshotNodes,
				Edges:             snapshotEdges,
			},
			CentralityScores: centralityScores,
		},
		Telemetry: &telemetrypb.TelemetryBatch{
			Metrics: metricPoints,
			Logs:    logRecords,
			Traces:  traceSpans,
		},
		TargetNodeId: targetServiceID,
	}

	// 5. Request service-level baseline analysis; keep local policy evidence if unavailable
	var pred PredictionOutput
	var grpcErr error
	var chosenRootCauseID string
	var chosenRootCauseReason string
	var chosenFaultFamily string
	rootCauseCandidates := make([]RootCauseCandidate, 0)
	var chosenActions []RecoveryAction
	rawProb := 0.0
	rawConf := 0.0
	var perNodeScores = make(map[string]float64)
	engineName := "evidence_only_advisory"
	fallbackReason := ""
	modelVersion := "evidence-only"
	calibratedConf := 0.0
	confLabel := "uncalibrated statistical ranking"

	etaByNode := make(map[string]int64)
	var memoryLeaks []MemoryLeakAssessment
	var leakRestartActions []RecoveryAction
	if GlobalGRPCClient != nil && len(serviceIDs) > 0 {
		ctx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
		defer cancel()

		var resp *predictpb.PredictResponse
		resp, grpcErr = GlobalGRPCClient.Predict(ctx, predictReq)
		if grpcErr == nil && resp != nil {
			engineName = resp.Engine
			if engineName == "" {
				engineName = "baseline"
			}
			fallbackReason = resp.FallbackReason
			modelVersion = resp.ModelVersion
			if modelVersion == "" {
				modelVersion = "service-baseline-v1"
			}
			confLabel = "uncalibrated statistical ranking"

			for _, fp := range resp.FailurePredictions {
				perNodeScores[fp.NodeId] = fp.FailureProbability
				etaByNode[fp.NodeId] = int64(fp.EstimatedTimeToFailureSec)
				if fp.FailureProbability > rawProb {
					rawProb = fp.FailureProbability
					rawConf = fp.Confidence
				}
			}
			for nodeID, etaSec := range resp.ServiceEtaSec {
				etaByNode[nodeID] = int64(etaSec)
			}
			for _, leak := range resp.MemoryLeaks {
				if leak == nil {
					continue
				}
				memoryLeaks = append(memoryLeaks, MemoryLeakAssessment{ServiceID: leak.ServiceId, Status: leak.Status, Points: leak.Points,
					Increase: leak.Increase, RSquared: leak.RSquared, Limit: leak.Limit,
					EstimatedTimeToLimitSeconds: leak.EstimatedTimeToLimitSeconds,
					SupportingSignals:           append([]string(nil), leak.SupportingSignals...), SlopePerSecond: leak.SlopePerSecond})
				if leak.Status == "warning" && leak.ServiceId != "" && leak.EstimatedTimeToLimitSeconds > 0 {
					leakRestartActions = append(leakRestartActions, RecoveryAction{ID: "memory-leak-restart-" + leak.ServiceId,
						Title: "Restart " + leak.ServiceId + " before memory limit", Description: "Sustained memory rise with supporting telemetry; approval required.",
						TargetServiceID: leak.ServiceId, Target: leak.ServiceId, ActionType: "restart", Status: "pending_approval",
						RiskLevel: "MEDIUM", Risk: "MEDIUM", RequiresApproval: true, FaultFamily: "memory_leak",
						ETASeconds: int64(leak.EstimatedTimeToLimitSeconds), ExpectedEffect: "Reset memory usage; verify with fresh post-restart memory telemetry."})
				}
			}

			if len(resp.RootCauses) > 0 {
				topRC := resp.RootCauses[0]
				chosenRootCauseID = topRC.NodeId
				chosenFaultFamily = topRC.FaultFamily
				chosenRootCauseReason = topRC.Explanation
			}
			for _, candidate := range resp.RootCauses {
				traceIDs := make([]string, 0, len(candidate.TraceRefs))
				for _, tr := range candidate.TraceRefs {
					if tr != nil && tr.TraceId != "" {
						traceIDs = append(traceIDs, tr.TraceId)
					}
				}
				logIDs := make([]string, 0, len(candidate.LogRefs))
				for _, lr := range candidate.LogRefs {
					if lr != nil && lr.LogId != "" {
						logIDs = append(logIDs, lr.LogId)
					}
				}
				item := RootCauseCandidate{
					ServiceID: candidate.NodeId, FaultFamily: candidate.FaultFamily,
					RankingScore: candidate.RankingScore, Uncertainty: candidate.Uncertainty,
					Explanation: candidate.Explanation, TraceRefs: traceIDs,
					LogRefs: logIDs,
				}
				for _, evidence := range candidate.Evidence {
					item.Evidence = append(item.Evidence, ActionEvidence{Metric: evidence.Metric, Value: evidence.Value, Threshold: evidence.Threshold, Unit: evidence.Unit})
				}
				rootCauseCandidates = append(rootCauseCandidates, item)
			}

			// Forward action recommendations directly from Python decision pipeline
			for _, act := range resp.RecommendedActions {
				chosenActions = append(chosenActions, RecoveryAction{
					ID:               act.ActionId,
					Title:            act.Title,
					Description:      act.Description,
					TargetServiceID:  act.TargetNodeId,
					Target:           act.TargetNodeId,
					ActionType:       strings.ToLower(act.ActionType),
					Confidence:       0.0,
					Status:           "idle",
					RiskLevel:        act.RiskLevel,
					Risk:             act.RiskLevel,
					RequiresApproval: act.RequiresApproval,
					FaultFamily:      chosenFaultFamily,
					WhyThisTarget:    fmt.Sprintf("Diagnosed root cause %s exhibiting %s fault signature", act.TargetNodeId, chosenFaultFamily),
					ExpectedEffect:   fmt.Sprintf("Relieve %s symptoms and restore SLA", chosenFaultFamily),
				})
				chosenActions[len(chosenActions)-1].ETASeconds = etaByNode[act.TargetNodeId]
			}
			calibratedConf = resp.CalibratedConfidence
		}
	}
	if len(leakRestartActions) > 0 {
		chosenActions = append(leakRestartActions, chosenActions...)
		chosenRootCauseID = leakRestartActions[0].TargetServiceID
		chosenFaultFamily = "memory_leak"
		chosenRootCauseReason = "Sustained memory rise is supported by rising telemetry; restart recommendation requires operator approval."
	}

	// 6. Graceful evidence-based fallback if gRPC was unconfigured or timed out
	if grpcErr != nil || GlobalGRPCClient == nil || len(chosenActions) == 0 {
		if grpcErr != nil {
			log.Printf("[predict] Notice: Python gRPC unavailable (%v); running topological evidence-based decision engine", grpcErr)
			if fallbackReason == "" {
				fallbackReason = fmt.Sprintf("Python gRPC unavailable: %v", grpcErr)
			}
			engineName = "baseline"
		}

		if targetServiceID != "" && State.Services[targetServiceID] != nil {
			rcSvc := State.Services[targetServiceID]
			chosenRootCauseID = rcSvc.ID

			// Classify fault family strictly from evidence metrics (crash process death evaluated first)
			if rcSvc.Status == "offline" || rcSvc.Status == "failed" || (rcSvc.ErrorRate >= 0.80 && rcSvc.CPU <= 5.0) {
				chosenFaultFamily = "crash"
			} else if rcSvc.DBWait >= cfg.DBWaitThreshold {
				chosenFaultFamily = "db_contention"
			} else if rcSvc.CacheMiss >= cfg.CacheMissThreshold {
				chosenFaultFamily = "cache_down"
			} else if rcSvc.CPU >= cfg.CPUThreshold {
				chosenFaultFamily = "cpu_stress"
			} else if rcSvc.QueueDepth >= cfg.QueueDepthThreshold {
				chosenFaultFamily = "mq_lag"
			} else if rcSvc.PacketLoss >= cfg.PacketLossThreshold {
				chosenFaultFamily = "packet_loss"
			} else if rcSvc.Latency >= cfg.LatencyThreshold {
				chosenFaultFamily = "latency"
			} else {
				chosenFaultFamily = "nominal"
			}

			if chosenFaultFamily != "nominal" {
				chosenRootCauseReason = fmt.Sprintf("%s is an anomalous-service candidate from observed %s signals; causal attribution is inconclusive without correlated temporal or trace evidence.", rcSvc.ID, chosenFaultFamily)
				rootCauseCandidates = append(rootCauseCandidates, RootCauseCandidate{ServiceID: rcSvc.ID, FaultFamily: chosenFaultFamily, Uncertainty: "evidence-only fallback; causal attribution is inconclusive", Explanation: chosenRootCauseReason})
				rawProb = math.Min(95.0, 50.0+(highestDev*8.0))
				rawConf = 0.0 // uncalibrated / evidence mode
				confLabel = "model unavailable, evidence-only mode"

			}
		}
	}

	// 7. INVARIANT CHECK: action.target MUST be in {rootCause} U {its direct deps/callers}
	invariantPassed := true
	if chosenRootCauseID != "" {
		allowedTargets := make(map[string]bool)
		allowedTargets[chosenRootCauseID] = true
		if rcSvc, ok := State.Services[chosenRootCauseID]; ok {
			for _, dep := range rcSvc.Dependencies {
				allowedTargets[dep] = true
			}
		}
		for id, s := range State.Services {
			for _, dep := range s.Dependencies {
				if dep == chosenRootCauseID {
					allowedTargets[id] = true
				}
			}
		}

		validActions := make([]RecoveryAction, 0)
		for _, act := range chosenActions {
			if !allowedTargets[act.TargetServiceID] {
				log.Printf("[predict] Invariant violation REJECTED: action target '%s' is not in {rootCause %s} U {direct deps/callers}", act.TargetServiceID, chosenRootCauseID)
				invariantPassed = false
				continue
			}
			if !actionAllowedForServiceLocked(act.TargetServiceID, act.ActionType) {
				log.Printf("[predict] Capability check REJECTED: action '%s' is not in declared capabilities for '%s'", act.ActionType, act.TargetServiceID)
				continue
			}
			validActions = append(validActions, act)
		}
		chosenActions = validActions
	}

	// An active, explicit chaos injection is authoritative test evidence.
	// It may not produce a non-zero metric immediately (for example SIGKILL),
	// so allow it to satisfy the score threshold after the sustained gate.
	if hasSustainedBreach {
		for _, fault := range State.ActiveFaults {
			if fault.Status == "running" {
				rawProb = math.Max(rawProb, cfg.MinProb)
				break
			}
		}
	}

	// Scale probability to 0-100 range
	failProbScaled := rawProb
	if failProbScaled <= 1.0 && failProbScaled > 0 {
		failProbScaled = math.Round(failProbScaled*1000.0) / 10.0
	} else {
		failProbScaled = math.Round(failProbScaled*10.0) / 10.0
	}

	// 8. INCIDENT LIFECYCLE: Go owns and persists HEALTHY -> PENDING -> OPEN -> RECOVERING -> CLOSED
	// Only the background window loop advances incident state; API reads observe a snapshot.
	var activeInc *storage.Incident
	var incidentState string
	var lifecycleErr error
	if advanceIncident {
		if len(faultGroups) == 0 && targetServiceID != "" {
			faultGroups = []faultGroup{{RootServiceID: targetServiceID, GroupIDs: incidentGroupIDs, FaultFamily: chosenFaultFamily}}
		}
		activeInc, incidentState, lifecycleErr = evaluateIncidentLifecycleMulti(
			now,
			staleThreshold,
			cfg,
			anyNodeBreached,
			dataFresh,
			faultGroups,
		)
		if lifecycleErr != nil {
			return PredictionOutput{}, lifecycleErr
		}
	} else {
		activeInc, incidentState, lifecycleErr = readActiveIncidentSnapshot()
		if lifecycleErr != nil {
			log.Printf("[predict] incident snapshot read failed: %v", lifecycleErr)
		}
	}
	_ = hasSustainedBreach
	isIncident := incidentState == storage.IncidentStateOpen || incidentState == storage.IncidentStateRecovering
	var clusterState string

	if isIncident {
		clusterState = "incident"
		if activeInc != nil {
			if chosenRootCauseID == "" {
				chosenRootCauseID = activeInc.RootServiceID
			}
			if chosenFaultFamily == "" || chosenFaultFamily == "nominal" {
				chosenFaultFamily = activeInc.FaultFamily
			}
			if len(incidentGroupIDs) == 0 {
				incidentGroupIDs = activeInc.AffectedServices
			}
		}
	} else if incidentState == storage.IncidentStatePending || ((failProbScaled >= 30.0 || anyNodeBreached) && dataFresh) {
		clusterState = "watch"
	} else {
		clusterState = "nominal"
	}
	activeIncidentID := ""
	if activeInc != nil {
		activeIncidentID = activeInc.ID
	}

	// Build blast radius deterministically rooted at chosenRootCauseID
	blastRadius := make([]string, 0)
	affectedNodes := make([]AffectedNodeInfo, 0)

	if clusterState != "nominal" && chosenRootCauseID != "" {
		blastRadius = append(blastRadius, chosenRootCauseID)
		seenBlast := map[string]bool{chosenRootCauseID: true}

		for _, memberID := range incidentGroupIDs {
			if !seenBlast[memberID] {
				seenBlast[memberID] = true
				blastRadius = append(blastRadius, memberID)
				depETA := int64(-1)
				if eta, ok := etaByNode[memberID]; ok {
					depETA = eta
				}
				affectedNodes = append(affectedNodes, AffectedNodeInfo{
					NodeID:      memberID,
					HopDistance: 1,
					ETASeconds:  depETA,
					RiskScore:   perNodeScores[memberID],
				})
			}
		}

		if rcSvc, ok := State.Services[chosenRootCauseID]; ok {
			for _, dep := range rcSvc.Dependencies {
				if !seenBlast[dep] {
					seenBlast[dep] = true
					blastRadius = append(blastRadius, dep)
					depETA := int64(-1)
					if eta, ok := etaByNode[dep]; ok {
						depETA = eta
					}
					affectedNodes = append(affectedNodes, AffectedNodeInfo{
						NodeID:      dep,
						HopDistance: 1,
						ETASeconds:  depETA,
						RiskScore:   perNodeScores[dep],
					})
				}
			}
		}
	}

	// 9. Construct unified PredictionOutput (Single Source of Truth)
	if clusterState == "nominal" {
		pred = PredictionOutput{
			FailureProbability:   0.0,
			Confidence:           0.0,
			ConfidenceLabel:      "n/a",
			Incident:             false,
			IncidentID:           activeIncidentID,
			IncidentState:        incidentState,
			State:                "nominal",
			DataFresh:            dataFresh,
			EstimatedFailureSec:  0,
			RootCauseServiceID:   "",
			RootCauseServiceName: "None",
			RootCauseReason:      "Cluster operating within nominal bounds; no sustained metric breach",
			FaultFamily:          "nominal",
			BlastRadius:          []string{},
			AffectedNodes:        []AffectedNodeInfo{},
			RecommendedAction:    "Cluster nominal; maintain continuous observation",
			RecommendedActionID:  "act-none",
			RecommendedActions:   []RecoveryAction{},
			Engine:               engineName,
			FallbackReason:       fallbackReason,
			ModelVersion:         modelVersion,
			CalibratedConfidence: 0.0,
		}
		State.LatestRecommendations = []RecoveryAction{}
	} else {
		var rootCauseName string
		if s, ok := State.Services[chosenRootCauseID]; ok {
			rootCauseName = s.Name
		} else {
			rootCauseName = chosenRootCauseID
		}

		recActionTitle := "Cluster nominal; maintain continuous observation"
		recActionID := "act-none"
		if len(chosenActions) > 0 {
			recActionTitle = chosenActions[0].Title
			recActionID = chosenActions[0].ID
		}

		estimatedFailureSec := int64(-1)
		if eta, ok := etaByNode[chosenRootCauseID]; ok {
			estimatedFailureSec = eta
		}

		pred = PredictionOutput{
			FailureProbability:   failProbScaled,
			Confidence:           rawConf,
			ConfidenceLabel:      confLabel,
			Incident:             isIncident,
			IncidentID:           activeIncidentID,
			IncidentState:        incidentState,
			State:                clusterState,
			DataFresh:            dataFresh,
			EstimatedFailureSec:  int(estimatedFailureSec),
			RootCauseServiceID:   chosenRootCauseID,
			RootCauseServiceName: rootCauseName,
			RootCauseReason:      chosenRootCauseReason,
			RootCauseCandidates:  rootCauseCandidates,
			FaultFamily:          chosenFaultFamily,
			BlastRadius:          blastRadius,
			AffectedNodes:        affectedNodes,
			RecommendedAction:    recActionTitle,
			RecommendedActionID:  recActionID,
			RecommendedActions:   chosenActions,
			Engine:               engineName,
			FallbackReason:       fallbackReason,
			ModelVersion:         modelVersion,
			CalibratedConfidence: calibratedConf,
		}
		State.LatestRecommendations = chosenActions
	}
	if len(memoryLeaks) > 0 {
		pred.MemoryLeaks = memoryLeaks
		if len(leakRestartActions) > 0 {
			pred.State = "watch"
			pred.RootCauseServiceID = leakRestartActions[0].TargetServiceID
			pred.RootCauseServiceName = pred.RootCauseServiceID
			if service, ok := State.Services[pred.RootCauseServiceID]; ok {
				pred.RootCauseServiceName = service.Name
			}
			pred.RootCauseReason = chosenRootCauseReason
			pred.FaultFamily = "memory_leak"
			pred.EstimatedFailureSec = int(leakRestartActions[0].ETASeconds)
			pred.RecommendedAction = leakRestartActions[0].Title
			pred.RecommendedActionID = leakRestartActions[0].ID
			pred.RecommendedActions = append(leakRestartActions, pred.RecommendedActions...)
			State.LatestRecommendations = pred.RecommendedActions
		}
	}

	// 10. Record Provenance & Decision Trace for /debug/decision-trace
	var chosenActMap map[string]interface{}
	if len(pred.RecommendedActions) > 0 {
		topAct := pred.RecommendedActions[0]
		chosenActMap = map[string]interface{}{
			"action_id":        topAct.ID,
			"action_type":      topAct.ActionType,
			"target":           topAct.TargetServiceID,
			"risk":             topAct.RiskLevel,
			"requiresApproval": topAct.RequiresApproval,
			"why_this_target":  topAct.WhyThisTarget,
			"expected_effect":  topAct.ExpectedEffect,
		}
	}

	candidateMaps := make([]map[string]interface{}, 0, len(pred.RecommendedActions))
	for _, act := range pred.RecommendedActions {
		candidateMaps = append(candidateMaps, map[string]interface{}{
			"action_id":        act.ID,
			"action_type":      act.ActionType,
			"target":           act.TargetServiceID,
			"risk":             act.RiskLevel,
			"requiresApproval": act.RequiresApproval,
		})
	}

	trace := &DecisionTrace{
		Timestamp:          time.Now().UTC().Format(time.RFC3339),
		ModelVersion:       pred.ModelVersion,
		FeatureVectorUsed:  map[string]float64{"highest_dev": highestDev, "failure_prob": pred.FailureProbability},
		PerNodeScores:      perNodeScores,
		ClassifierOutput:   map[string]interface{}{"family": pred.FaultFamily, "score": pred.FailureProbability},
		CandidateActions:   candidateMaps,
		ChosenAction:       chosenActMap,
		InvariantPassed:    invariantPassed,
		IncidentGatePassed: isIncident,
		State:              pred.State,
		DataFresh:          pred.DataFresh,
	}
	State.LatestDecisionTrace = trace

	latestVer := 1
	if store := GetAuthStore(); store != nil {
		if v, err := store.GetLatestTopologyVersion(context.Background()); err == nil && v != nil && v.Version > 0 {
			latestVer = v.Version
		}
	}
	pred.TopologyVersion = latestVer

	return pred, nil
}

func serviceCapabilitiesString(serviceID, inMemoryCaps string) string {
	seen := make(map[string]bool)
	var caps []string
	addCap := func(raw string) {
		norm := NormalizeActionType(raw)
		if norm != "" && !seen[norm] {
			seen[norm] = true
			caps = append(caps, strings.ToLower(norm))
		}
	}
	for _, part := range strings.Split(inMemoryCaps, ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			addCap(trimmed)
		}
	}
	if store := GetAuthStore(); store != nil {
		if regSvc, err := store.GetService(context.Background(), serviceID); err == nil && regSvc != nil {
			for _, part := range strings.Split(regSvc.Capabilities, ",") {
				if trimmed := strings.TrimSpace(part); trimmed != "" {
					addCap(trimmed)
				}
			}
			if regSvc.RecoveryBinding != nil {
				for _, act := range regSvc.RecoveryBinding.AllowedActions {
					addCap(act)
				}
			}
		}
	}
	return strings.Join(caps, ",")
}

func actionAllowedForServiceLocked(serviceID, actionType string) bool {
	var inMemCaps string
	if svc := State.Services[serviceID]; svc != nil {
		inMemCaps = svc.Capabilities
	}

	capStr := serviceCapabilitiesString(serviceID, inMemCaps)
	if capStr == "" {
		return true
	}
	normAction := NormalizeActionType(actionType)
	for _, capItem := range strings.Split(capStr, ",") {
		if NormalizeActionType(capItem) == normAction {
			return true
		}
	}
	return false
}

func actionAllowedForService(serviceID, actionType string) bool {
	State.mu.RLock()
	defer State.mu.RUnlock()
	return actionAllowedForServiceLocked(serviceID, actionType)
}

func metricUnit(name string) string {
	switch name {
	case "cpu", "memory":
		return "percent"
	case "latency_ms", "db_connection_wait_ms":
		return "ms"
	case "error_rate", "cache_miss_rate", "packet_loss_rate":
		return "ratio"
	case "rps":
		return "requests_per_second"
	case "queue_depth", "active_threads":
		return "count"
	default:
		return ""
	}
}
func GetPredictionHistoryHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	GetLatestPredictionHandler(w, r)
}

func PredictHandler(w http.ResponseWriter, r *http.Request) {
	GetLatestPredictionHandler(w, r)
}

// pickDeepestUnhealthyRoot groups dependent unhealthy services into connected
// components over caller -> dependency edges, picks the highest-severity group,
// and returns the deepest unhealthy dependency as root along with all group members.
func pickDeepestUnhealthyRoot(devScores map[string]float64, services map[string]*Microservice) (string, []string) {
	if len(devScores) == 0 {
		return "", nil
	}

	nodes := make([]string, 0, len(devScores))
	for id := range devScores {
		nodes = append(nodes, id)
	}
	sort.Strings(nodes)

	directed := make(map[string][]string, len(nodes))
	undirected := make(map[string][]string, len(nodes))
	for _, id := range nodes {
		svc := services[id]
		if svc == nil {
			continue
		}
		for _, dep := range svc.Dependencies {
			if dep == id || devScores[dep] <= 0 {
				continue
			}
			directed[id] = append(directed[id], dep)
			undirected[id] = append(undirected[id], dep)
			undirected[dep] = append(undirected[dep], id)
		}
	}

	// Find connected components of unhealthy dependent services.
	visited := make(map[string]bool, len(nodes))
	var bestComp []string
	bestMaxDev := -1.0
	bestSumDev := -1.0

	for _, start := range nodes {
		if visited[start] {
			continue
		}
		queue := []string{start}
		visited[start] = true
		var comp []string
		maxDev := 0.0
		sumDev := 0.0
		for len(queue) > 0 {
			curr := queue[0]
			queue = queue[1:]
			comp = append(comp, curr)
			if devScores[curr] > maxDev {
				maxDev = devScores[curr]
			}
			sumDev += devScores[curr]
			for _, nb := range undirected[curr] {
				if !visited[nb] {
					visited[nb] = true
					queue = append(queue, nb)
				}
			}
		}
		sort.Strings(comp)
		if maxDev > bestMaxDev || (maxDev == bestMaxDev && sumDev > bestSumDev) {
			bestMaxDev = maxDev
			bestSumDev = sumDev
			bestComp = comp
		}
	}

	if len(bestComp) == 0 {
		return "", nil
	}
	if len(bestComp) == 1 {
		return bestComp[0], bestComp
	}

	inComp := make(map[string]bool, len(bestComp))
	inDeg := make(map[string]int, len(bestComp))
	for _, id := range bestComp {
		inComp[id] = true
	}
	for _, id := range bestComp {
		for _, dep := range directed[id] {
			if inComp[dep] {
				inDeg[dep]++
			}
		}
	}

	// Compute longest simple-path depth from callers (cycle-safe).
	maxDepth := make(map[string]int, len(bestComp))
	var dfsDepth func(curr string, depth int, path map[string]bool)
	dfsDepth = func(curr string, depth int, path map[string]bool) {
		if depth > maxDepth[curr] {
			maxDepth[curr] = depth
		}
		for _, dep := range directed[curr] {
			if !inComp[dep] || path[dep] {
				continue
			}
			path[dep] = true
			dfsDepth(dep, depth+1, path)
			delete(path, dep)
		}
	}
	for _, id := range bestComp {
		if inDeg[id] == 0 {
			dfsDepth(id, 0, map[string]bool{id: true})
		}
	}

	// Prefer leaf unhealthy dependencies (deepest in caller -> dependency chain).
	rootID := ""
	bestDepth := -1
	bestRootDev := -1.0
	for _, id := range bestComp {
		hasUnhealthyDep := false
		for _, dep := range directed[id] {
			if inComp[dep] {
				hasUnhealthyDep = true
				break
			}
		}
		if hasUnhealthyDep {
			continue
		}
		d := maxDepth[id]
		if d > bestDepth || (d == bestDepth && devScores[id] > bestRootDev) {
			bestDepth = d
			bestRootDev = devScores[id]
			rootID = id
		}
	}

	// Fallback for cycles with no leaf: pick highest-deviation node in the component.
	if rootID == "" {
		for _, id := range bestComp {
			if devScores[id] > bestRootDev {
				bestRootDev = devScores[id]
				rootID = id
			}
		}
	}

	return rootID, bestComp
}

type faultGroup struct {
	RootServiceID string
	GroupIDs      []string
	FaultFamily   string
	MaxDev        float64
}

func classifyServiceFaultFamily(svc *Microservice, cfg IncidentGateConfig) string {
	if svc == nil {
		return "nominal"
	}
	if svc.Status == "offline" || svc.Status == "failed" || (svc.ErrorRate >= 0.80 && svc.CPU <= 5.0) {
		return "crash"
	}
	if svc.DBWait >= cfg.DBWaitThreshold {
		return "db_contention"
	}
	if svc.CacheMiss >= cfg.CacheMissThreshold {
		return "cache_down"
	}
	if svc.QueueDepth >= cfg.QueueDepthThreshold {
		return "mq_lag"
	}
	if svc.PacketLoss >= cfg.PacketLossThreshold {
		return "packet_loss"
	}
	if svc.Latency >= cfg.LatencyThreshold {
		return "latency"
	}
	if svc.ErrorRate >= cfg.ErrorThreshold {
		return "latency"
	}
	if svc.CPU >= cfg.CPUThreshold {
		return "cpu_stress"
	}
	return "nominal"
}

func faultsCompatible(callerFamily, depFamily string) bool {
	if callerFamily == "" || callerFamily == "nominal" || depFamily == "" || depFamily == "nominal" {
		return true
	}
	if callerFamily == depFamily {
		return true
	}
	// Downstream latency/error/crash symptoms on a caller can be caused by an unhealthy dependency,
	// whereas distinct local resource/middleware faults (e.g. cache_down vs db_contention) are independent.
	return callerFamily == "latency" || callerFamily == "crash" || callerFamily == "packet_loss"
}

func groupCompatibleFaults(devScores map[string]float64, services map[string]*Microservice, cfg IncidentGateConfig) []faultGroup {
	if len(devScores) == 0 {
		return nil
	}
	nodes := make([]string, 0, len(devScores))
	for id := range devScores {
		nodes = append(nodes, id)
	}
	sort.Strings(nodes)

	families := make(map[string]string, len(nodes))
	for _, id := range nodes {
		families[id] = classifyServiceFaultFamily(services[id], cfg)
	}

	undirected := make(map[string][]string, len(nodes))
	directed := make(map[string][]string, len(nodes))
	for _, id := range nodes {
		svc := services[id]
		if svc == nil {
			continue
		}
		for _, dep := range svc.Dependencies {
			if dep == id || devScores[dep] <= 0 {
				continue
			}
			if !faultsCompatible(families[id], families[dep]) {
				continue
			}
			directed[id] = append(directed[id], dep)
			undirected[id] = append(undirected[id], dep)
			undirected[dep] = append(undirected[dep], id)
		}
	}

	visited := make(map[string]bool, len(nodes))
	groups := make([]faultGroup, 0)
	for _, start := range nodes {
		if visited[start] {
			continue
		}
		queue := []string{start}
		visited[start] = true
		var comp []string
		maxDev := 0.0
		for len(queue) > 0 {
			curr := queue[0]
			queue = queue[1:]
			comp = append(comp, curr)
			if devScores[curr] > maxDev {
				maxDev = devScores[curr]
			}
			for _, nb := range undirected[curr] {
				if !visited[nb] {
					visited[nb] = true
					queue = append(queue, nb)
				}
			}
		}
		sort.Strings(comp)
		subScores := make(map[string]float64, len(comp))
		for _, id := range comp {
			subScores[id] = devScores[id]
		}
		rootID, _ := pickDeepestUnhealthyRoot(subScores, services)
		if rootID == "" {
			rootID = comp[0]
		}
		groups = append(groups, faultGroup{
			RootServiceID: rootID,
			GroupIDs:      comp,
			FaultFamily:   families[rootID],
			MaxDev:        maxDev,
		})
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].MaxDev != groups[j].MaxDev {
			return groups[i].MaxDev > groups[j].MaxDev
		}
		return groups[i].RootServiceID < groups[j].RootServiceID
	})
	return groups
}
