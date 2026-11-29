package web

import "testing"

func TestMatchesTaskPrefix(t *testing.T) {
	cases := []struct {
		id, prefix string
		want       bool
	}{
		{"TMD-012", "", true},
		{"009", "", true},
		{"TMD-012", "TMD-", true},
		{"dr-001", "dr-", true},
		{"TMD-012", "tmd-", false},
		{"TMD-012", "CON-", false},
		{"TMD-012", "TMD", false},
		{"009", "TMD-", false},
		{"a3f9x2", "a3f9x", false},
		{"TMD009", "TMD-", false},
		{"TMD-009-extra", "TMD-", false},
		{"TMD-", "TMD-", false},
		{"TMD-009b", "TMD-", false},
		{"WEB2-001", "WEB2-", false},
		{"01-002", "01-", false},
		{"PROJ-SUB-001", "PROJ-SUB-", false},
		{"PROJ-SUB-001", "PROJ-", false},
		{"f47ac10b-58cc-4372-a567-0e02b2c3d479", "f47ac10b-", false},
		{"ÄB-001", "ÄB-", false},
	}
	for _, tc := range cases {
		if got := matchesTaskPrefix(tc.id, tc.prefix); got != tc.want {
			t.Errorf("matchesTaskPrefix(%q, %q) = %v, want %v", tc.id, tc.prefix, got, tc.want)
		}
	}
}
