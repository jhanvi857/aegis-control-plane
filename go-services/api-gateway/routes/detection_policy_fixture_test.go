package routes

import (
	"os"
	"path/filepath"
	"testing"

	"gopkg.in/yaml.v3"
)

type sharedSeverityFixture struct {
	Rules    map[string]detectionSignalRule `yaml:"rules"`
	Services map[string]struct {
		Signals map[string]detectionSignalRule `yaml:"signals"`
	} `yaml:"services"`
	Cases []struct {
		Name         string               `yaml:"name"`
		Service      string               `yaml:"service"`
		Stale        bool                 `yaml:"stale"`
		RequestCount *int                 `yaml:"request_count"`
		Observations []map[string]float64 `yaml:"observations"`
		Expected     string               `yaml:"expected"`
	} `yaml:"cases"`
}

func TestSharedSeverityFixture(t *testing.T) {
	fixturePath := filepath.Join("..", "..", "..", "tests", "fixtures", "severity_cases.yaml")
	data, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatal(err)
	}
	var fixture sharedSeverityFixture
	if err := yaml.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	rulesData, err := yaml.Marshal(detectionConfig{Signals: fixture.Rules, Services: fixture.Services})
	if err != nil {
		t.Fatal(err)
	}
	rulesPath := filepath.Join(t.TempDir(), "rules.yaml")
	if err := os.WriteFile(rulesPath, rulesData, 0600); err != nil {
		t.Fatal(err)
	}
	if err := LoadDetectionConfig(rulesPath); err != nil {
		t.Fatal(err)
	}
	for _, testCase := range fixture.Cases {
		t.Run(testCase.Name, func(t *testing.T) {
			streaks := map[string]int{}
			var values map[string]float64
			for _, observation := range testCase.Observations {
				values = observation
				for metric, value := range observation {
					rule := detectionRule(testCase.Service, metric, 0)
					breached := value >= rule.Threshold
					if rule.Direction == "low" {
						breached = value <= rule.Threshold
					}
					if breached {
						streaks[metric]++
					} else {
						streaks[metric] = 0
					}
				}
			}
			got := EvaluateDetectionSeverity(testCase.Service, values, streaks, !testCase.Stale, testCase.RequestCount)
			if got != testCase.Expected {
				t.Fatalf("severity = %s, want %s", got, testCase.Expected)
			}
		})
	}
}
