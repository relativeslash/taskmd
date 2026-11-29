package web

import (
	"github.com/driangle/taskmd/sdk/go/feed"
	"github.com/driangle/taskmd/sdk/go/model"
)

// matchesTaskPrefix reports whether id is prefix plus a non-empty digit run,
// i.e. ASCII letters, a hyphen and digits where letters+hyphen equal prefix.
// An empty prefix (All prefixes) matches every id. Comparison is case-sensitive.
func matchesTaskPrefix(id, prefix string) bool {
	if prefix == "" {
		return true
	}
	i := 0
	for i < len(id) && (id[i]|0x20 >= 'a' && id[i]|0x20 <= 'z') {
		i++
	}
	if i == 0 || i >= len(id) || id[i] != '-' || id[:i+1] != prefix {
		return false
	}
	for _, c := range []byte(id[i+1:]) {
		if c < '0' || c > '9' {
			return false
		}
	}
	return i+1 < len(id)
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
