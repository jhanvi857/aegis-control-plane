package routes

import (
	"fmt"
	"math"
	"os"
	"strconv"
	"strings"
	"sync"

	"gopkg.in/yaml.v3"
)

type detectionSignalRule struct {
	Threshold    float64 `yaml:"threshold"`
	Direction    string  `yaml:"direction"`
	Unit         string  `yaml:"unit"`
	hasThreshold bool
}

func (r *detectionSignalRule) UnmarshalYAML(node *yaml.Node) error {
	type plain detectionSignalRule
	var parsed plain
	if err := node.Decode(&parsed); err != nil {
		return err
	}
	*r = detectionSignalRule(parsed)
	for i := 0; i+1 < len(node.Content); i += 2 {
		if node.Content[i].Value == "threshold" {
			r.hasThreshold = true
		}
	}
	return nil
}

type detectionConfig struct {
	Signals  map[string]detectionSignalRule `yaml:"signals"`
	Services map[string]struct {
		Signals map[string]detectionSignalRule `yaml:"signals"`
	} `yaml:"services"`
}

var detectionRules struct {
	sync.RWMutex
	config detectionConfig
}

func LoadDetectionConfig(path string) error {
	var config detectionConfig
	if strings.TrimSpace(path) == "" {
		config.Signals = map[string]detectionSignalRule{
			"cpu_usage":             {Threshold: 85, Direction: "high", Unit: "percent", hasThreshold: true},
			"memory_usage":          {Threshold: 90, Direction: "high", Unit: "percent", hasThreshold: true},
			"p95_latency_ms":        {Threshold: 300, Direction: "high", Unit: "ms", hasThreshold: true},
			"p99_latency_ms":        {Threshold: 1000, Direction: "high", Unit: "ms", hasThreshold: true},
			"error_rate":            {Threshold: 0.05, Direction: "high", Unit: "ratio", hasThreshold: true},
			"queue_depth":           {Threshold: 10, Direction: "high", Unit: "items", hasThreshold: true},
			"db_connection_wait_ms": {Threshold: 200, Direction: "high", Unit: "ms", hasThreshold: true},
			"cache_miss_rate":       {Threshold: 0.70, Direction: "high", Unit: "ratio", hasThreshold: true},
			"packet_loss_rate":      {Threshold: 0.15, Direction: "high", Unit: "ratio", hasThreshold: true},
		}
	} else {
		data, err := os.ReadFile(path)
		if err != nil {
			return fmt.Errorf("read detection config %s: %w", path, err)
		}
		if err := yaml.Unmarshal(data, &config); err != nil {
			return fmt.Errorf("parse detection config: %w", err)
		}
	}
	if len(config.Signals) == 0 {
		return fmt.Errorf("detection config requires signals")
	}
	validate := func(name string, rule detectionSignalRule) error {
		if !rule.hasThreshold || math.IsNaN(rule.Threshold) || math.IsInf(rule.Threshold, 0) || (rule.Direction != "high" && rule.Direction != "low") {
			return fmt.Errorf("invalid detection rule %s", name)
		}
		return nil
	}
	for name, rule := range config.Signals {
		if rule.Direction == "" {
			rule.Direction = "high"
			config.Signals[name] = rule
		}
		if err := validate(name, rule); err != nil {
			return err
		}
	}
	for service, override := range config.Services {
		for name, rule := range override.Signals {
			if rule.Direction == "" {
				rule.Direction = "high"
				override.Signals[name] = rule
			}
			if err := validate(service+"."+name, rule); err != nil {
				return err
			}
		}
		config.Services[service] = override
	}
	for name, rule := range config.Signals {
		key := "AEGIS_SIGNAL_" + strings.ToUpper(strings.NewReplacer(".", "_", "-", "_").Replace(name)) + "_THRESHOLD"
		if raw := strings.TrimSpace(os.Getenv(key)); raw != "" {
			value, parseErr := strconv.ParseFloat(raw, 64)
			if parseErr != nil || math.IsNaN(value) || math.IsInf(value, 0) {
				return fmt.Errorf("invalid %s", key)
			}
			rule.Threshold = value
			config.Signals[name] = rule
		}
	}
	detectionRules.Lock()
	detectionRules.config = config
	detectionRules.Unlock()
	return nil
}

func detectionRule(service, metric string, fallback float64) detectionSignalRule {
	detectionRules.RLock()
	defer detectionRules.RUnlock()
	name := strings.ToLower(metric)
	rule, ok := detectionRules.config.Signals[name]
	if serviceRule, exists := detectionRules.config.Services[service]; exists {
		if override, found := serviceRule.Signals[name]; found {
			rule, ok = override, true
		}
	}
	if !ok {
		return detectionSignalRule{Threshold: fallback, Direction: "high"}
	}
	return rule
}

func signalBreached(service, metric string, value, fallback float64) bool {
	rule := detectionRule(service, metric, fallback)
	if rule.Direction == "low" {
		return value <= rule.Threshold
	}
	return value >= rule.Threshold
}

func EvaluateDetectionSeverity(service string, values map[string]float64, streaks map[string]int, fresh bool, requestCount *int) string {
	if !fresh || requestCount != nil && *requestCount < 20 {
		return "unknown"
	}
	impact, resource, severe, anomalous := false, false, false, false
	known := false
	for metric, value := range values {
		detectionRules.RLock()
		_, exists := detectionRules.config.Signals[metric]
		if serviceRule, ok := detectionRules.config.Services[service]; ok {
			if _, found := serviceRule.Signals[metric]; found {
				exists = true
			}
		}
		detectionRules.RUnlock()
		fallback := 0.0
		rule := detectionRule(service, metric, fallback)
		if !exists {
			continue
		}
		known = true
		breached := value >= rule.Threshold
		if rule.Direction == "low" {
			breached = value <= rule.Threshold
		}
		if breached {
			anomalous = true
		}
		if !breached || streaks[metric] < 3 {
			continue
		}
		switch metric {
		case "latency_ms", "p95_latency_ms", "p99_latency_ms", "error_rate":
			impact = true
			if rule.Direction == "high" && value >= 2*rule.Threshold || rule.Direction == "low" && value <= rule.Threshold/2 {
				severe = true
			}
		case "cpu_usage", "memory_usage", "queue_depth", "db_connection_wait_ms", "active_threads":
			resource = true
		}
	}
	if !known {
		return "unknown"
	}
	if severe || impact && resource {
		return "critical"
	}
	if impact || resource {
		return "warning"
	}
	if anomalous {
		return "info"
	}
	return "healthy"
}
