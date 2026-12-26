package routes

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

func getIncidentWindowConfig() (openWindows int, closeWindows int) {
	openWindows = 3
	if v := strings.TrimSpace(os.Getenv("AEGIS_INCIDENT_OPEN_WINDOWS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			openWindows = parsed
		}
	} else if v := strings.TrimSpace(os.Getenv("AEGIS_INCIDENT_MIN_WINDOWS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			openWindows = parsed
		}
	}
	closeWindows = 5
	if v := strings.TrimSpace(os.Getenv("AEGIS_INCIDENT_CLOSE_WINDOWS")); v != "" {
		if parsed, err := strconv.Atoi(v); err == nil && parsed > 0 {
			closeWindows = parsed
		}
	}
	return openWindows, closeWindows
}

func incidentGroupKey(rootID string, group []string, faultFamily string) string {
	seen := make(map[string]struct{}, len(group)+1)
	items := make([]string, 0, len(group)+1)
	if rootID != "" {
		seen[rootID] = struct{}{}
		items = append(items, rootID)
	}
	for _, g := range group {
		if g == "" {
			continue
		}
		if _, ok := seen[g]; !ok {
			seen[g] = struct{}{}
			items = append(items, g)
		}
	}
	sort.Strings(items)
	return strings.Join(items, ",") + "|" + strings.ToLower(strings.TrimSpace(faultFamily))
}

func newStableIncidentID(groupKey string, createdAt time.Time) string {
	sum := sha256.Sum256([]byte(groupKey + "|" + strconv.FormatInt(createdAt.UnixNano(), 10)))
	return "inc-" + hex.EncodeToString(sum[:8])
}

func sharesAnyService(a, b []string) bool {
	if len(a) == 0 || len(b) == 0 {
		return false
	}
	set := make(map[string]struct{}, len(a))
	for _, item := range a {
		if item != "" {
			set[item] = struct{}{}
		}
	}
	for _, item := range b {
		if _, ok := set[item]; ok {
			return true
		}
	}
	return false
}

func mergeServiceLists(existing, incoming []string) []string {
	seen := make(map[string]struct{}, len(existing)+len(incoming))
	out := make([]string, 0, len(existing)+len(incoming))
	for _, s := range existing {
		if s == "" {
			continue
		}
		if _, ok := seen[s]; !ok {
			seen[s] = struct{}{}
			out = append(out, s)
		}
	}
	for _, s := range incoming {
		if s == "" {
			continue
		}
		if _, ok := seen[s]; !ok {
			seen[s] = struct{}{}
			out = append(out, s)
		}
	}
	return out
}

// readActiveIncidentSnapshot reads the current incident state from storage without
// advancing windows or mutating persisted state. Safe for API read paths.
func readActiveIncidentSnapshot() (active *storage.Incident, incidentState string, err error) {
	store := GetAuthStore()
	if store == nil {
		return nil, storage.IncidentStateHealthy, nil
	}
	persisted, err := store.ListIncidents(context.Background(), 50)
	if err != nil {
		log.Printf("[incident-lifecycle] failed to list incidents on read: %v", err)
		return nil, storage.IncidentStateHealthy, err
	}
	var latestClosed *storage.Incident
	var pending *storage.Incident
	for _, inc := range persisted {
		if inc == nil {
			continue
		}
		if inc.State == storage.IncidentStateOpen || inc.State == storage.IncidentStateRecovering {
			return inc, inc.State, nil
		}
		if inc.State == storage.IncidentStatePending && pending == nil {
			pending = inc
		}
		if inc.State == storage.IncidentStateClosed && latestClosed == nil {
			latestClosed = inc
		}
	}
	if pending != nil {
		return pending, pending.State, nil
	}
	if latestClosed != nil {
		return latestClosed, storage.IncidentStateHealthy, nil
	}
	return nil, storage.IncidentStateHealthy, nil
}

// evaluateIncidentLifecycle updates the Go-owned, persisted incident state machine
// under State.mu lock. Python only supplies per-window evidence; Go owns all state.
func evaluateIncidentLifecycle(
	now time.Time,
	staleThreshold time.Duration,
	cfg IncidentGateConfig,
	anyNodeBreached bool,
	dataFresh bool,
	targetServiceID string,
	groupIDs []string,
	faultFamily string,
) (active *storage.Incident, incidentState string, err error) {
	var groups []faultGroup
	if targetServiceID != "" {
		groups = []faultGroup{{
			RootServiceID: targetServiceID,
			GroupIDs:      groupIDs,
			FaultFamily:   faultFamily,
		}}
	}
	return evaluateIncidentLifecycleMulti(now, staleThreshold, cfg, anyNodeBreached, dataFresh, groups)
}

func evaluateIncidentLifecycleMulti(
	now time.Time,
	staleThreshold time.Duration,
	cfg IncidentGateConfig,
	anyNodeBreached bool,
	dataFresh bool,
	faultGroups []faultGroup,
) (active *storage.Incident, incidentState string, err error) {
	openWindows, closeWindows := getIncidentWindowConfig()
	store := GetAuthStore()
	var persisted []*storage.Incident
	if store != nil {
		persisted, err = store.ListIncidents(context.Background(), 50)
		if err != nil {
			log.Printf("[incident-lifecycle] failed to list incidents: %v", err)
			return nil, storage.IncidentStateHealthy, err
		}
	}

	// Collect active (PENDING, OPEN, RECOVERING) incidents.
	activeList := make([]*storage.Incident, 0)
	for _, inc := range persisted {
		if inc == nil {
			continue
		}
		if inc.State == storage.IncidentStatePending ||
			inc.State == storage.IncidentStateOpen ||
			inc.State == storage.IncidentStateRecovering {
			activeList = append(activeList, inc)
		}
	}

	matchedGroups := make([]bool, len(faultGroups))

	// 1. Update existing active incidents first.
	var primary *storage.Incident
	for _, inc := range activeList {
		// Check whether this incident's services are affected or healthy in this window.
		incServices := mergeServiceLists([]string{inc.RootServiceID}, inc.AffectedServices)
		allFresh := len(incServices) > 0
		anyBreachedInInc := false
		for _, sid := range incServices {
			svc := State.Services[sid]
			if svc == nil || svc.LastIngestTime.IsZero() || now.Sub(svc.LastIngestTime) > staleThreshold || svc.DataStatus != "fresh" {
				allFresh = false
				continue
			}
			if isMetricBreached(svc, cfg) {
				anyBreachedInInc = true
			} else {
				for _, fault := range State.ActiveFaults {
					if fault.TargetServiceID == sid && fault.Status == "running" {
						anyBreachedInInc = true
						break
					}
				}
			}
		}

		// Match only fault groups with the same root OR compatible propagating faults;
		// never merge independent faults just because services are connected.
		for gi, fg := range faultGroups {
			if fg.RootServiceID == "" {
				continue
			}
			fgServices := mergeServiceLists([]string{fg.RootServiceID}, fg.GroupIDs)
			sameRoot := inc.RootServiceID == fg.RootServiceID
			compatibleOverlap := sharesAnyService(incServices, fgServices) &&
				(inc.FaultFamily == fg.FaultFamily || inc.FaultFamily == "" || inc.FaultFamily == "nominal" ||
					(faultsCompatible(inc.FaultFamily, fg.FaultFamily) && faultsCompatible(fg.FaultFamily, inc.FaultFamily)))
			if anyNodeBreached && (sameRoot || compatibleOverlap) {
				anyBreachedInInc = true
				matchedGroups[gi] = true
				inc.AffectedServices = mergeServiceLists(inc.AffectedServices, fgServices)
				if fg.FaultFamily != "" && fg.FaultFamily != "nominal" && (inc.FaultFamily == "" || inc.FaultFamily == "nominal") {
					inc.FaultFamily = fg.FaultFamily
				}
			}
		}

		inc.OpenWindows = openWindows
		inc.CloseWindows = closeWindows
		inc.LastUpdatedAt = now

		if anyBreachedInInc {
			inc.BadWindows++
			inc.GoodWindows = 0
			switch inc.State {
			case storage.IncidentStatePending:
				if inc.BadWindows >= openWindows {
					inc.State = storage.IncidentStateOpen
					t := now
					inc.OpenedAt = &t
				}
			case storage.IncidentStateRecovering:
				// Bad window while RECOVERING returns to OPEN with the same stable ID.
				inc.State = storage.IncidentStateOpen
			}
		} else if !allFresh || !dataFresh {
			// Missing/stale telemetry NEVER counts as healthy.
			inc.GoodWindows = 0
		} else {
			// Fresh healthy window for all services in this incident group.
			switch inc.State {
			case storage.IncidentStatePending:
				inc.State = storage.IncidentStateHealthy
				inc.BadWindows = 0
				inc.GoodWindows = 0
			case storage.IncidentStateOpen:
				inc.GoodWindows = 1
				if inc.GoodWindows >= closeWindows {
					inc.State = storage.IncidentStateClosed
					t := now
					inc.ClosedAt = &t
				} else {
					inc.State = storage.IncidentStateRecovering
					t := now
					inc.RecoveringAt = &t
				}
			case storage.IncidentStateRecovering:
				inc.GoodWindows++
				if inc.GoodWindows >= closeWindows {
					inc.State = storage.IncidentStateClosed
					t := now
					inc.ClosedAt = &t
				}
			}
		}

		if store != nil {
			if err := store.UpsertIncident(context.Background(), inc); err != nil {
				log.Printf("[incident-lifecycle] failed to upsert incident %s: %v", inc.ID, err)
				return nil, "", err
			}
		}
		if primary == nil || (inc.State == storage.IncidentStateOpen || inc.State == storage.IncidentStateRecovering) {
			primary = inc
		}
	}

	// 2. For each unmatched fault group in a bad window, create its own PENDING incident.
	if anyNodeBreached {
		for gi, fg := range faultGroups {
			if matchedGroups[gi] || fg.RootServiceID == "" {
				continue
			}
			currentGroup := mergeServiceLists([]string{fg.RootServiceID}, fg.GroupIDs)
			gKey := incidentGroupKey(fg.RootServiceID, currentGroup, fg.FaultFamily)
			inc := &storage.Incident{
				ID:               newStableIncidentID(gKey, now),
				GroupKey:         gKey,
				State:            storage.IncidentStatePending,
				RootServiceID:    fg.RootServiceID,
				AffectedServices: currentGroup,
				FaultFamily:      fg.FaultFamily,
				OpenWindows:      openWindows,
				CloseWindows:     closeWindows,
				BadWindows:       1,
				GoodWindows:      0,
				LastUpdatedAt:    now,
				CreatedAt:        now,
			}
			if openWindows <= 1 {
				inc.State = storage.IncidentStateOpen
				t := now
				inc.OpenedAt = &t
			}
			if store != nil {
				if err := store.UpsertIncident(context.Background(), inc); err != nil {
					log.Printf("[incident-lifecycle] failed to upsert incident %s: %v", inc.ID, err)
					return nil, "", err
				}
			}
			if primary == nil {
				primary = inc
			}
		}
	}

	if primary == nil {
		return nil, storage.IncidentStateHealthy, nil
	}
	return primary, primary.State, nil
}

func ListIncidentsHandler(w http.ResponseWriter, r *http.Request) {
	store := GetAuthStore()
	if store == nil {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode([]interface{}{})
		return
	}
	incidents, err := store.ListIncidents(r.Context(), 100)
	if err != nil {
		http.Error(w, `{"error":"failed to list incidents"}`, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(incidents)
}
