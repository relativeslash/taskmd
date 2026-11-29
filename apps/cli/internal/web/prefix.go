package web

import "regexp"

// prefixedID is ASCII letters, one hyphen, digits and nothing else. The
// filter prefix is the letters plus the hyphen: "TMD-012" -> "TMD-".
var prefixedID = regexp.MustCompile(`^([A-Za-z]+-)[0-9]+$`)

// matchesTaskPrefix reports whether id belongs to the selected filter prefix.
// An empty prefix means All prefixes. Comparison is case-sensitive.
func matchesTaskPrefix(id, prefix string) bool {
	if prefix == "" {
		return true
	}
	m := prefixedID.FindStringSubmatch(id)
	return m != nil && m[1] == prefix
}
