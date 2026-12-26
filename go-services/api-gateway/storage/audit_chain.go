package storage

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"sort"
)

func auditEntryHash(entry *AuditLogEntry, secret string) string {
	canonical := struct {
		ID              int64
		Timestamp       int64
		ActorID         string
		ActorEmail      string
		ActorRole       string
		Action          string
		TargetServiceID string
		RiskLevel       string
		ApprovalStatus  string
		Payload         string
		ResultStatus    string
		ErrorMessage    string
		IPAddress       string
		PreviousHash    string
	}{entry.ID, entry.Timestamp.UTC().UnixNano(), entry.ActorID, entry.ActorEmail, entry.ActorRole,
		entry.Action, entry.TargetServiceID, entry.RiskLevel, entry.ApprovalStatus, entry.Payload,
		entry.ResultStatus, entry.ErrorMessage, entry.IPAddress, entry.PreviousHash}
	data, _ := json.Marshal(canonical)
	sum := sha256.Sum256(data)
	if secret == "" {
		return hex.EncodeToString(sum[:])
	}
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write(sum[:])
	return hex.EncodeToString(mac.Sum(nil))
}

func currentAuditSigningSecret() string { return os.Getenv("AEGIS_AUDIT_SIGNING_SECRET") }

// VerifyAuditChain checks an ordered or unordered collection of audit entries.
func VerifyAuditChain(entries []*AuditLogEntry, secret string) bool {
	ordered := append([]*AuditLogEntry(nil), entries...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i].ID < ordered[j].ID })
	previous := ""
	for _, entry := range ordered {
		if entry == nil || entry.PreviousHash != previous || entry.EntryHash == "" ||
			!hmac.Equal([]byte(entry.EntryHash), []byte(auditEntryHash(entry, secret))) {
			return false
		}
		previous = entry.EntryHash
	}
	return true
}
