package web

import (
	"regexp"

	"github.com/driangle/taskmd/sdk/go/feed"
	"github.com/driangle/taskmd/sdk/go/model"
)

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

// filterTasksByPrefix keeps the tasks whose id matches the "prefix" query value.
func filterTasksByPrefix(tasks []*model.Task, prefix string) []*model.Task {
	if prefix == "" {
		return tasks
	}
	kept := make([]*model.Task, 0, len(tasks))
	for _, t := range tasks {
		if matchesTaskPrefix(t.ID, prefix) {
			kept = append(kept, t)
		}
	}
	return kept
}

// filterFeedByPrefix keeps an entry when any task id attributed to it (its own
// or one on a file change) matches, and when it names no task id at all.
func filterFeedByPrefix(entries []feed.FeedEntry, prefix string) []feed.FeedEntry {
	if prefix == "" {
		return entries
	}
	kept := make([]feed.FeedEntry, 0, len(entries))
	for _, e := range entries {
		attributed, matched := false, false
		for _, id := range append([]string{e.TaskID}, fileTaskIDs(e.Files)...) {
			if id == "" {
				continue
			}
			attributed = true
			matched = matched || matchesTaskPrefix(id, prefix)
		}
		if matched || !attributed {
			kept = append(kept, e)
		}
	}
	return kept
}

func fileTaskIDs(files []feed.FileChange) []string {
	ids := make([]string, len(files))
	for i, f := range files {
		ids[i] = f.TaskID
	}
	return ids
}
