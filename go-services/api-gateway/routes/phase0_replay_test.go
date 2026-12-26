package routes

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

type phase0Fixture struct {
	RecordedAt string `json:"recorded_at"`
	Topology   string `json:"topology"`
	Windows    []struct {
		Window             int               `json:"window"`
		Phase              string            `json:"phase"`
		OffsetMs           int64             `json:"offset_ms"`
		OTLPMetrics        []json.RawMessage `json:"otlp_metrics"`
		OTLPTraces         json.RawMessage   `json:"otlp_traces"`
		ObservedPrediction struct {
			State              string  `json:"state"`
			Incident           bool    `json:"incident"`
			RootCauseServiceID string  `json:"rootCauseServiceId"`
			FailureProbability float64 `json:"failureProbability"`
		} `json:"observed_prediction"`
	} `json:"windows"`
}

// rewriteOTLPTimestamps updates recorded UnixNano timestamps in the OTLP JSON
// payload to nowNs so the replay test exercises freshness-gated detection with
// the exact recorded metric values and trace topology.
func rewriteOTLPTimestamps(raw json.RawMessage, nowNs int64) []byte {
	var doc map[string]interface{}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return raw
	}
	nowStr := strconv.FormatInt(nowNs, 10)
	startStr := strconv.FormatInt(nowNs-int64(20*time.Millisecond), 10)
	if rms, ok := doc["resourceMetrics"].([]interface{}); ok {
		for _, rm := range rms {
			rmMap, _ := rm.(map[string]interface{})
			sms, _ := rmMap["scopeMetrics"].([]interface{})
			for _, sm := range sms {
				smMap, _ := sm.(map[string]interface{})
				metrics, _ := smMap["metrics"].([]interface{})
				for _, m := range metrics {
					mMap, _ := m.(map[string]interface{})
					gauge, _ := mMap["gauge"].(map[string]interface{})
					dps, _ := gauge["dataPoints"].([]interface{})
					for _, dp := range dps {
						dpMap, _ := dp.(map[string]interface{})
						dpMap["timeUnixNano"] = nowStr
					}
				}
			}
		}
	}
	if rss, ok := doc["resourceSpans"].([]interface{}); ok {
		for _, rs := range rss {
			rsMap, _ := rs.(map[string]interface{})
			sss, _ := rsMap["scopeSpans"].([]interface{})
			for _, ss := range sss {
				ssMap, _ := ss.(map[string]interface{})
				spans, _ := ssMap["spans"].([]interface{})
				for _, sp := range spans {
					spMap, _ := sp.(map[string]interface{})
					spMap["startTimeUnixNano"] = startStr
					spMap["endTimeUnixNano"] = nowStr
				}
			}
		}
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return raw
	}
	return out
}

func TestPhase0ChainTelemetryReplay(t *testing.T) {
	fixturePath := filepath.Join("..", "..", "..", "tests", "fixtures", "phase0_chain_telemetry.json")
	data, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("read phase0 fixture: %v", err)
	}
	var fixture phase0Fixture
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatalf("unmarshal phase0 fixture: %v", err)
	}
	if len(fixture.Windows) == 0 {
		t.Fatal("phase0 fixture has no recorded windows")
	}

	InitState()
	SetAuthStore(storage.NewMemoryStore())
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")

	var openedInFault bool
	var highLoadOpened bool

	for _, w := range fixture.Windows {
		nowNs := time.Now().UnixNano()
		for _, rawMetric := range w.OTLPMetrics {
			body := rewriteOTLPTimestamps(rawMetric, nowNs)
			req := httptest.NewRequest(http.MethodPost, "/v1/metrics", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			IngestOTLPMetricsHandler(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("window %d metrics ingest HTTP %d: %s", w.Window, rec.Code, rec.Body.String())
			}
		}
		if len(w.OTLPTraces) > 0 {
			body := rewriteOTLPTimestamps(w.OTLPTraces, nowNs)
			req := httptest.NewRequest(http.MethodPost, "/v1/traces", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			IngestOTLPTracesHandler(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("window %d traces ingest HTTP %d: %s", w.Window, rec.Code, rec.Body.String())
			}
		}

		pred, err := AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("window %d AdvanceIncidentWindow: %v", w.Window, err)
		}
		t.Logf("win=%02d phase=%-20s state=%-8s incident=%-5v root=%s", w.Window, w.Phase, pred.State, pred.Incident, pred.RootCauseServiceID)

		if w.Phase == "high_load" && pred.Incident {
			highLoadOpened = true
		}
		if w.Phase == "fault_active" && pred.Incident {
			openedInFault = true
			if pred.RootCauseServiceID != "node-c" {
				t.Fatalf("window %d: expected root cause node-c during fault, got %q", w.Window, pred.RootCauseServiceID)
			}
		}
	}

	if highLoadOpened {
		t.Fatal("high_load with normal latency/errors should not open an incident")
	}
	if !openedInFault {
		t.Fatal("fault_active on node-c should open an incident")
	}
}
