package web

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/driangle/taskmd/apps/cli/internal/worktree"
	"github.com/driangle/taskmd/sdk/go/board"
	"github.com/driangle/taskmd/sdk/go/effort"
	"github.com/driangle/taskmd/sdk/go/feed"
	"github.com/driangle/taskmd/sdk/go/metrics"
	"github.com/driangle/taskmd/sdk/go/next"
	"github.com/driangle/taskmd/sdk/go/search"
	"github.com/driangle/taskmd/sdk/go/tracks"
	"github.com/driangle/taskmd/sdk/go/validator"
)

func createTestTaskDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()

	task1 := `---
id: "001"
title: "Task One"
status: pending
priority: high
effort: small
tags:
  - setup
---
# Task One
`
	task2 := `---
id: "002"
title: "Task Two"
status: in-progress
priority: medium
effort: medium
dependencies:
  - "001"
tags:
  - core
---
# Task Two
`
	os.WriteFile(filepath.Join(dir, "001-task-one.md"), []byte(task1), 0644)
	os.WriteFile(filepath.Join(dir, "002-task-two.md"), []byte(task2), 0644)
	return dir
}

func TestHandleTasks(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks", nil)
	rec := httptest.NewRecorder()

	handleTasks(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	ct := rec.Header().Get("Content-Type")
	if ct != "application/json" {
		t.Fatalf("expected application/json, got %s", ct)
	}

	var tasks []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &tasks); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(tasks) != 2 {
		t.Fatalf("expected 2 tasks, got %d", len(tasks))
	}
}

func TestHandleTaskByID_Success(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/001", nil)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleTaskByID(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	ct := rec.Header().Get("Content-Type")
	if ct != "application/json" {
		t.Fatalf("expected application/json, got %s", ct)
	}

	var task map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &task); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if task["id"] != "001" {
		t.Fatalf("expected task ID 001, got %v", task["id"])
	}

	if task["title"] != "Task One" {
		t.Fatalf("expected title 'Task One', got %v", task["title"])
	}

	// Verify body is included
	body, ok := task["body"]
	if !ok {
		t.Fatal("expected body field in response")
	}
	if body == "" || body == nil {
		t.Fatal("expected non-empty body")
	}
}

func TestHandleTaskByID_WithWorklog(t *testing.T) {
	dir := createTestTaskDir(t)

	worklogContent := `## 2025-01-15T10:00:00Z

Started working.

## 2025-01-15T14:30:00Z

Done.
`
	createWorklogFile(t, dir, "001", worklogContent)

	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/001", nil)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleTaskByID(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var task map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &task); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	entryCount, ok := task["worklog_entries"].(float64)
	if !ok || int(entryCount) != 2 {
		t.Errorf("expected worklog_entries=2, got %v", task["worklog_entries"])
	}

	updated, ok := task["worklog_updated"].(string)
	if !ok || !strings.Contains(updated, "2025-01-15") {
		t.Errorf("expected worklog_updated with 2025-01-15, got %v", task["worklog_updated"])
	}
}

func TestHandleTaskByID_EmptyID(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/", nil)
	rec := httptest.NewRecorder()

	handleTaskByID(dp)(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestHandleTaskByID_NotFound(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/999", nil)
	req.SetPathValue("id", "999")
	rec := httptest.NewRecorder()

	handleTaskByID(dp)(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestHandleBoard(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/board?groupBy=status", nil)
	rec := httptest.NewRecorder()

	handleBoard(dp, nil, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var groups []board.JSONGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &groups); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(groups) == 0 {
		t.Fatal("expected at least one group")
	}
}

func TestHandleBoardDefaultGroupBy(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/board", nil)
	rec := httptest.NewRecorder()

	handleBoard(dp, nil, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}

func TestHandleBoardInvalidGroupBy(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/board?groupBy=invalid", nil)
	rec := httptest.NewRecorder()

	handleBoard(dp, nil, effort.Default())(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestHandleBoardPhaseGrouping_ConfigOrder(t *testing.T) {
	dir := t.TempDir()

	// Create tasks with different phases
	for _, tc := range []struct{ file, content string }{
		{"001.md", "---\nid: \"001\"\ntitle: \"T1\"\nstatus: pending\nphase: beta\n---\n"},
		{"002.md", "---\nid: \"002\"\ntitle: \"T2\"\nstatus: pending\nphase: alpha\n---\n"},
		{"003.md", "---\nid: \"003\"\ntitle: \"T3\"\nstatus: pending\nphase: gamma\n---\n"},
		{"004.md", "---\nid: \"004\"\ntitle: \"T4\"\nstatus: pending\n---\n"},
	} {
		os.WriteFile(filepath.Join(dir, tc.file), []byte(tc.content), 0644)
	}

	dp := NewDataProvider(dir, false)
	phases := []PhaseInfo{
		{ID: "gamma", Name: "Gamma"},
		{ID: "alpha", Name: "Alpha"},
		{ID: "beta", Name: "Beta"},
	}

	req := httptest.NewRequest(http.MethodGet, "/api/board?groupBy=phase", nil)
	rec := httptest.NewRecorder()

	handleBoard(dp, phases, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var groups []board.JSONGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &groups); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(groups) != 4 {
		t.Fatalf("expected 4 groups (3 phases + unphased), got %d", len(groups))
	}

	// Verify config order: gamma, alpha, beta, (none)
	expectedOrder := []string{"gamma", "alpha", "beta", "(none)"}
	for i, want := range expectedOrder {
		if groups[i].Group != want {
			t.Errorf("groups[%d].Group = %q, want %q", i, groups[i].Group, want)
		}
	}
}

func TestHandleBoardPhaseGrouping_NilPhases(t *testing.T) {
	dir := t.TempDir()

	os.WriteFile(filepath.Join(dir, "001.md"), []byte("---\nid: \"001\"\ntitle: \"T1\"\nstatus: pending\nphase: beta\n---\n"), 0644)
	os.WriteFile(filepath.Join(dir, "002.md"), []byte("---\nid: \"002\"\ntitle: \"T2\"\nstatus: pending\nphase: alpha\n---\n"), 0644)

	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/board?groupBy=phase", nil)
	rec := httptest.NewRecorder()

	// No phases configured — should still work with alphabetical order
	handleBoard(dp, nil, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var groups []board.JSONGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &groups); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	// Alphabetical when no config: alpha, beta
	if len(groups) != 2 {
		t.Fatalf("expected 2 groups, got %d", len(groups))
	}
	if groups[0].Group != "alpha" {
		t.Errorf("groups[0].Group = %q, want %q", groups[0].Group, "alpha")
	}
}

func TestHandleGraph(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/graph", nil)
	rec := httptest.NewRecorder()

	handleGraph(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if _, ok := result["nodes"]; !ok {
		t.Fatal("expected 'nodes' in graph response")
	}
	if _, ok := result["edges"]; !ok {
		t.Fatal("expected 'edges' in graph response")
	}
}

func TestHandleGraph_ParentOnlyTree(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "FX-04-billing.md"), []byte("---\nid: FX-04\ntitle: Billing\nstatus: pending\ntype: epic\n---\n"), 0644)
	os.WriteFile(filepath.Join(dir, "FX-05-invoicing.md"), []byte("---\nid: FX-05\ntitle: Invoicing\nstatus: pending\ntype: feature\nparent: FX-04\n---\n"), 0644)
	dp := NewDataProvider(dir, false)

	rec := httptest.NewRecorder()
	handleGraph(dp)(rec, httptest.NewRequest(http.MethodGet, "/api/graph", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var result struct {
		Nodes []map[string]any `json:"nodes"`
		Edges []map[string]any `json:"edges"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	parents := map[string]any{}
	for _, n := range result.Nodes {
		parents[n["id"].(string)] = n["parent"]
	}
	want := map[string]any{"FX-04": nil, "FX-05": "FX-04"}
	if !reflect.DeepEqual(parents, want) {
		t.Errorf("node parents = %v, want %v", parents, want)
	}
	if result.Edges == nil || len(result.Edges) != 0 {
		t.Errorf("edges = %v, want empty list", result.Edges)
	}
}

func TestHandleGraphMermaid(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/graph/mermaid", nil)
	rec := httptest.NewRecorder()

	handleGraphMermaid(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	body := rec.Body.String()
	if len(body) == 0 {
		t.Fatal("expected non-empty mermaid output")
	}

	ct := rec.Header().Get("Content-Type")
	if ct != "text/plain" {
		t.Fatalf("expected text/plain, got %s", ct)
	}
}

func TestHandleStats(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/stats", nil)
	rec := httptest.NewRecorder()

	handleStats(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var m metrics.Metrics
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if m.TotalTasks != 2 {
		t.Fatalf("expected 2 total tasks, got %d", m.TotalTasks)
	}

	// Verify tags are included (test fixtures have "setup" and "core")
	if len(m.TagsByCount) != 2 {
		t.Fatalf("expected 2 tags, got %d", len(m.TagsByCount))
	}
	// Both have count 1, so alphabetical: core first, setup second
	if m.TagsByCount[0].Tag != "core" {
		t.Errorf("expected first tag 'core', got %q", m.TagsByCount[0].Tag)
	}
	if m.TagsByCount[1].Tag != "setup" {
		t.Errorf("expected second tag 'setup', got %q", m.TagsByCount[1].Tag)
	}
}

func TestHandleValidate(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/validate", nil)
	rec := httptest.NewRecorder()

	handleValidate(dp, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result validator.ValidationResult
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
}

// PUT /api/tasks/{id} tests

func TestHandleUpdateTask_Success(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"status":"completed"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var task map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &task); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if task["status"] != "completed" {
		t.Errorf("expected status completed, got %v", task["status"])
	}

	// Verify file was actually updated
	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	if !strings.Contains(string(content), "status: completed") {
		t.Error("expected file to contain updated status")
	}
}

func TestHandleUpdateTask_EmptyID(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"status":"completed"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/", body)
	// Don't set path value to simulate empty ID
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestHandleUpdateTask_NotFound(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"status":"completed"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/999", body)
	req.SetPathValue("id", "999")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestHandleUpdateTask_InvalidStatus(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"status":"invalid"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if errResp.Error != "validation failed" {
		t.Errorf("expected 'validation failed', got %q", errResp.Error)
	}
}

func TestHandleUpdateTask_InvalidJSON(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`not json`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestHandleUpdateTask_Title(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"title":"New Title"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	if !strings.Contains(string(content), `title: "New Title"`) {
		t.Errorf("expected title update in file, got:\n%s", string(content))
	}
}

func TestHandleUpdateTask_Body(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"body":"# Updated\n\nNew body content."}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	s := string(content)
	if !strings.Contains(s, "New body content.") {
		t.Error("expected new body content in file")
	}
	if strings.Contains(s, "# Task One") {
		t.Error("expected old body to be replaced")
	}
}

func TestHandleUpdateTask_Tags(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"tags":["new-a","new-b"]}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var task map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &task); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	tags, ok := task["tags"].([]any)
	if !ok {
		t.Fatalf("expected tags array, got %T", task["tags"])
	}
	if len(tags) != 2 {
		t.Fatalf("expected 2 tags, got %d", len(tags))
	}
}

func TestHandleUpdateTask_Type(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"type":"feature"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	if !strings.Contains(string(content), "type: feature") {
		t.Errorf("expected file to contain 'type: feature', got:\n%s", string(content))
	}
}

func TestHandleUpdateTask_TypeEpic(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"type":"epic"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	if !strings.Contains(string(content), "type: epic") {
		t.Errorf("expected file to contain 'type: epic', got:\n%s", string(content))
	}
}

func TestHandleUpdateTask_InvalidType(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"type":"invalid"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if errResp.Error != "validation failed" {
		t.Errorf("expected 'validation failed', got %q", errResp.Error)
	}
}

func TestHandleUpdateTask_PartialUpdate(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	// Only update priority, everything else should be preserved
	body := strings.NewReader(`{"priority":"low"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, false, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	content, _ := os.ReadFile(filepath.Join(dir, "001-task-one.md"))
	s := string(content)
	if !strings.Contains(s, "priority: low") {
		t.Error("expected priority to be updated")
	}
	if !strings.Contains(s, "status: pending") {
		t.Error("expected status to be preserved")
	}
	if !strings.Contains(s, "effort: small") {
		t.Error("expected effort to be preserved")
	}
}

// GET /api/config tests

func TestHandleConfig(t *testing.T) {
	cfg := Config{ReadOnly: false, Version: "1.2.3-abc1234"}

	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	rec := httptest.NewRecorder()

	handleConfig(cfg, nil)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var resp ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if resp.ReadOnly {
		t.Error("expected readonly to be false")
	}
	if resp.Version != "1.2.3-abc1234" {
		t.Errorf("expected version '1.2.3-abc1234', got %q", resp.Version)
	}
}

func TestHandleConfig_ReadOnly(t *testing.T) {
	cfg := Config{ReadOnly: true}

	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	rec := httptest.NewRecorder()

	handleConfig(cfg, nil)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var resp ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if !resp.ReadOnly {
		t.Error("expected readonly to be true")
	}
}

func TestHandleConfig_Efforts_DefaultVocabulary(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	rec := httptest.NewRecorder()

	handleConfig(Config{}, nil)(rec, req)

	var resp ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	want := []string{"small", "medium", "large"}
	if !reflect.DeepEqual(resp.Efforts, want) {
		t.Errorf("expected efforts %v, got %v", want, resp.Efforts)
	}
}

func TestHandleConfig_Efforts_CustomVocabulary(t *testing.T) {
	scale, err := effort.NewScale([]string{"xs", "s", "m", "l", "xl"})
	if err != nil {
		t.Fatalf("NewScale failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	rec := httptest.NewRecorder()

	handleConfig(Config{Efforts: scale}, nil)(rec, req)

	var resp ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	want := []string{"xs", "s", "m", "l", "xl"}
	if !reflect.DeepEqual(resp.Efforts, want) {
		t.Errorf("expected efforts %v, got %v", want, resp.Efforts)
	}
}

func TestHandleUpdateTask_ReadOnly(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	body := strings.NewReader(`{"status":"completed"}`)
	req := httptest.NewRequest(http.MethodPut, "/api/tasks/001", body)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleUpdateTask(dp, true, effort.Default())(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if errResp.Error != "server is in read-only mode" {
		t.Errorf("expected 'server is in read-only mode', got %q", errResp.Error)
	}
}

// GET /api/next tests

func TestHandleNext(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/next", nil)
	rec := httptest.NewRecorder()

	handleNext(dp, Config{})(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var recs []next.Recommendation
	if err := json.Unmarshal(rec.Body.Bytes(), &recs); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	// Task 001 is pending (actionable), 002 depends on 001 (blocked)
	if len(recs) != 1 {
		t.Fatalf("expected 1 recommendation, got %d", len(recs))
	}

	if recs[0].ID != "001" {
		t.Errorf("expected recommendation for task 001, got %s", recs[0].ID)
	}

	if recs[0].Score <= 0 {
		t.Errorf("expected positive score, got %d", recs[0].Score)
	}

	if recs[0].Rank != 1 {
		t.Errorf("expected rank 1, got %d", recs[0].Rank)
	}
}

func TestHandleNext_WithLimit(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/next?limit=1", nil)
	rec := httptest.NewRecorder()

	handleNext(dp, Config{})(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var recs []next.Recommendation
	if err := json.Unmarshal(rec.Body.Bytes(), &recs); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(recs) > 1 {
		t.Fatalf("expected at most 1 recommendation with limit=1, got %d", len(recs))
	}
}

func TestHandleNext_EmptyResult(t *testing.T) {
	dir := t.TempDir()

	// Create only completed tasks
	task := `---
id: "001"
title: "Done"
status: completed
priority: high
---
`
	os.WriteFile(filepath.Join(dir, "001.md"), []byte(task), 0644)

	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/next", nil)
	rec := httptest.NewRecorder()

	handleNext(dp, Config{})(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var recs []next.Recommendation
	if err := json.Unmarshal(rec.Body.Bytes(), &recs); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(recs) != 0 {
		t.Fatalf("expected 0 recommendations for all-completed tasks, got %d", len(recs))
	}
}

func TestHandleNext_DefaultLimit(t *testing.T) {
	dir := t.TempDir()

	// Create 7 pending tasks
	for i := 1; i <= 7; i++ {
		task := fmt.Sprintf(`---
id: "%03d"
title: "Task %d"
status: pending
priority: medium
---
`, i, i)
		os.WriteFile(filepath.Join(dir, fmt.Sprintf("%03d.md", i)), []byte(task), 0644)
	}

	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/next", nil)
	rec := httptest.NewRecorder()

	handleNext(dp, Config{})(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var recs []next.Recommendation
	if err := json.Unmarshal(rec.Body.Bytes(), &recs); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	// Default limit is 5
	if len(recs) != 5 {
		t.Fatalf("expected 5 recommendations (default limit), got %d", len(recs))
	}
}

// GET /api/tracks tests

func createTracksTestDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()

	task1 := `---
id: "010"
title: "Build auth API"
status: pending
priority: high
effort: medium
touches:
  - api/auth
  - db/users
---
`
	task2 := `---
id: "011"
title: "Build payment API"
status: pending
priority: medium
effort: large
touches:
  - api/payments
  - db/orders
---
`
	task3 := `---
id: "012"
title: "Update docs"
status: pending
priority: low
effort: small
---
`
	os.WriteFile(filepath.Join(dir, "010-auth.md"), []byte(task1), 0644)
	os.WriteFile(filepath.Join(dir, "011-payments.md"), []byte(task2), 0644)
	os.WriteFile(filepath.Join(dir, "012-docs.md"), []byte(task3), 0644)
	return dir
}

func fetchTracksResult(t *testing.T, dp *DataProvider, query string) tracks.Result {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/tracks"+query, nil)
	rec := httptest.NewRecorder()

	handleTracks(dp, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var result tracks.Result
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	return result
}

func findTrackTask(result tracks.Result, id string) *tracks.TrackTask {
	for _, track := range result.Tracks {
		for i := range track.Tasks {
			if track.Tasks[i].ID == id {
				return &track.Tasks[i]
			}
		}
	}
	return nil
}

func TestHandleTracks(t *testing.T) {
	dir := createTracksTestDir(t)
	dp := NewDataProvider(dir, false)
	result := fetchTracksResult(t, dp, "")

	if len(result.Tracks) < 1 {
		t.Fatal("expected at least one track")
	}

	if len(result.Flexible) != 1 {
		t.Fatalf("expected 1 flexible task, got %d", len(result.Flexible))
	}
	if result.Flexible[0].ID != "012" {
		t.Errorf("expected flexible task 012, got %s", result.Flexible[0].ID)
	}
}

func TestHandleTracks_EffortAndTouches(t *testing.T) {
	dir := createTracksTestDir(t)
	dp := NewDataProvider(dir, false)
	result := fetchTracksResult(t, dp, "")

	task := findTrackTask(result, "010")
	if task == nil {
		t.Fatal("expected task 010 in tracks")
		return
	}
	if task.Effort != "medium" {
		t.Errorf("expected effort 'medium', got %q", task.Effort)
	}
	if len(task.Touches) != 2 {
		t.Errorf("expected 2 touches, got %d", len(task.Touches))
	}
}

func TestHandleTracks_WithFilters(t *testing.T) {
	dir := createTracksTestDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tracks?filter=priority%3Dhigh", nil)
	rec := httptest.NewRecorder()

	handleTracks(dp, effort.Default())(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var result tracks.Result
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	// Only task 010 is high priority, should be in a track
	totalTasks := len(result.Flexible)
	for _, track := range result.Tracks {
		totalTasks += len(track.Tasks)
	}
	if totalTasks != 1 {
		t.Fatalf("expected 1 total task with priority=high filter, got %d", totalTasks)
	}
}

func TestHandleTracks_WithLimit(t *testing.T) {
	dir := t.TempDir()

	// Create tasks with non-overlapping scopes to force multiple tracks
	tasks := []struct {
		file, content string
	}{
		{"020.md", "---\nid: \"020\"\ntitle: \"Task A\"\nstatus: pending\npriority: high\ntouches:\n  - api/auth\n---\n"},
		{"021.md", "---\nid: \"021\"\ntitle: \"Task B\"\nstatus: pending\npriority: high\ntouches:\n  - api/payments\n---\n"},
	}
	for _, tc := range tasks {
		os.WriteFile(filepath.Join(dir, tc.file), []byte(tc.content), 0644)
	}

	dp := NewDataProvider(dir, false)

	// Without limit, should have 2 tracks (different scopes -> parallel)
	noLimit := fetchTracksResult(t, dp, "")
	if len(noLimit.Tracks) != 2 {
		t.Fatalf("expected 2 tracks without limit, got %d", len(noLimit.Tracks))
	}

	// With limit=1, should truncate to 1 track
	limited := fetchTracksResult(t, dp, "?limit=1")
	if len(limited.Tracks) != 1 {
		t.Fatalf("expected 1 track with limit=1, got %d", len(limited.Tracks))
	}
}

// Task ID prefix tests for /api/next and /api/tracks

// createPrefixTestDir builds a mixed source: actionable CON tasks and an
// unprefixed task outrank the TMD tasks, unfinished CON-003 blocks TMD-012,
// and TMD-021 is ready only because completed CON-006 is still in the source.
func createPrefixTestDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	tasks := map[string]string{
		"009":     "id: \"009\"\nstatus: pending\npriority: high",
		"CON-001": "id: CON-001\nstatus: pending\npriority: critical\nphase: p1\ntouches:\n  - con/a",
		"CON-002": "id: CON-002\nstatus: pending\npriority: critical\ntouches:\n  - con/b",
		"CON-003": "id: CON-003\nstatus: pending\npriority: high\ntouches:\n  - con/d",
		"CON-004": "id: CON-004\nstatus: pending\npriority: critical\ntouches:\n  - con/c",
		"CON-006": "id: CON-006\nstatus: completed\npriority: high",
		"TMD-012": "id: TMD-012\nstatus: pending\npriority: critical\ndependencies:\n  - CON-003\ntouches:\n  - tmd/endpoint",
		"TMD-020": "id: TMD-020\nstatus: pending\npriority: medium\nphase: p1\ntouches:\n  - tmd/docs",
		"TMD-021": "id: TMD-021\nstatus: pending\npriority: low\ndependencies:\n  - CON-006\ntouches:\n  - tmd/notes",
	}
	for id, fm := range tasks {
		content := "---\ntitle: \"" + id + "\"\n" + fm + "\n---\n"
		if err := os.WriteFile(filepath.Join(dir, id+".md"), []byte(content), 0644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func fetchNextIDs(t *testing.T, dp *DataProvider, query string) []string {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/next"+query, nil)
	rec := httptest.NewRecorder()
	handleNext(dp, Config{})(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var recs []next.Recommendation
	if err := json.Unmarshal(rec.Body.Bytes(), &recs); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	ids := []string{}
	for i, r := range recs {
		if r.Rank != i+1 {
			t.Errorf("%s: rank %d at position %d", r.ID, r.Rank, i+1)
		}
		ids = append(ids, r.ID)
	}
	return ids
}

// trackTaskIDs lists task IDs per track, then the flexible task IDs last.
func trackTaskIDs(result tracks.Result) [][]string {
	out := [][]string{}
	for _, track := range result.Tracks {
		ids := []string{}
		for _, task := range track.Tasks {
			ids = append(ids, task.ID)
		}
		out = append(out, ids)
	}
	flexible := []string{}
	for _, task := range result.Flexible {
		flexible = append(flexible, task.ID)
	}
	return append(out, flexible)
}

func TestHandleNext_Prefix(t *testing.T) {
	dp := NewDataProvider(createPrefixTestDir(t), false)
	cases := []struct {
		name, query string
		want        []string
	}{
		{"limit one skips higher-ranked non-matches", "?prefix=TMD-&limit=1", []string{"TMD-020"}},
		{"cross-prefix blocker and completed dependency stay effective", "?prefix=TMD-", []string{"TMD-020", "TMD-021"}},
		{"selected prefix hides other prefixes", "?prefix=CON-&limit=10", []string{"CON-003", "CON-001", "CON-002", "CON-004"}},
		{"case-sensitive prefix matches nothing", "?prefix=tmd-", []string{}},
		{"phase combines with prefix", "?phase=p1&prefix=TMD-&limit=1", []string{"TMD-020"}},
		{"phase without prefix is unchanged", "?phase=p1", []string{"CON-001", "TMD-020"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := fetchNextIDs(t, dp, tc.query); !reflect.DeepEqual(got, tc.want) {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestHandleNext_NoPrefixIsUnfiltered(t *testing.T) {
	dp := NewDataProvider(createPrefixTestDir(t), false)
	want := []string{"009", "CON-001", "CON-002", "CON-003", "CON-004", "TMD-020", "TMD-021"}
	for _, query := range []string{"?limit=10", "?prefix=&limit=10"} {
		got := fetchNextIDs(t, dp, query)
		sorted := append([]string(nil), got...)
		sort.Strings(sorted)
		if !reflect.DeepEqual(sorted, want) {
			t.Errorf("%s: got %v, want the same set as %v", query, got, want)
		}
	}
	if got := fetchNextIDs(t, dp, "?limit=1"); len(got) != 1 || strings.HasPrefix(got[0], "TMD-") {
		t.Errorf("expected a non-TMD task to fill the only unfiltered slot, got %v", got)
	}
}

func TestHandleTracks_Prefix(t *testing.T) {
	dp := NewDataProvider(createPrefixTestDir(t), false)
	cases := []struct {
		name, query string
		want        [][]string
	}{
		{"omits unrelated and blocked work", "?prefix=TMD-", [][]string{{"TMD-020"}, {"TMD-021"}, {}}},
		{"limit applies after the cut", "?prefix=TMD-&limit=1", [][]string{{"TMD-020"}, {}}},
		{"phase combines with prefix", "?phase=p1&prefix=TMD-", [][]string{{"TMD-020"}, {}}},
		{"case-sensitive prefix matches nothing", "?prefix=tmd-", [][]string{{}}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := trackTaskIDs(fetchTracksResult(t, dp, tc.query)); !reflect.DeepEqual(got, tc.want) {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestHandleTracks_NoPrefixIsUnfiltered(t *testing.T) {
	dp := NewDataProvider(createPrefixTestDir(t), false)
	want := fetchTracksResult(t, dp, "")
	if got := fetchTracksResult(t, dp, "?prefix="); !reflect.DeepEqual(got, want) {
		t.Errorf("empty prefix changed tracks: got %v, want %v", got, want)
	}
	all := trackTaskIDs(want)
	if flexible := all[len(all)-1]; !reflect.DeepEqual(flexible, []string{"009"}) {
		t.Errorf("expected unprefixed 009 as flexible work, got %v", flexible)
	}
	if len(all)-1 != 6 {
		t.Errorf("expected six unfiltered tracks, got %v", all)
	}
}

// GET /api/search tests

func TestHandleSearch_Success(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/search?q=Task", nil)
	rec := httptest.NewRecorder()

	handleSearch(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var results []search.Result
	if err := json.Unmarshal(rec.Body.Bytes(), &results); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(results) != 2 {
		t.Fatalf("expected 2 results, got %d", len(results))
	}
}

func TestHandleSearch_EmptyQuery(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/search", nil)
	rec := httptest.NewRecorder()

	handleSearch(dp)(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestHandleSearch_NoResults(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/search?q=zzzznonexistent", nil)
	rec := httptest.NewRecorder()

	handleSearch(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var results []search.Result
	if err := json.Unmarshal(rec.Body.Bytes(), &results); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(results) != 0 {
		t.Fatalf("expected 0 results, got %d", len(results))
	}
}

// GET /api/tasks/{id}/worklog tests

func createWorklogFile(t *testing.T, dir, taskID, content string) {
	t.Helper()
	wlDir := filepath.Join(dir, ".worklogs")
	if err := os.MkdirAll(wlDir, 0755); err != nil {
		t.Fatalf("failed to create worklogs dir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(wlDir, taskID+".md"), []byte(content), 0644); err != nil {
		t.Fatalf("failed to write worklog file: %v", err)
	}
}

func TestHandleWorklog_NoWorklog(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/001/worklog", nil)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleWorklog(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var entries []WorklogEntryJSON
	if err := json.Unmarshal(rec.Body.Bytes(), &entries); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(entries) != 0 {
		t.Fatalf("expected empty worklog, got %d entries", len(entries))
	}
}

func TestHandleWorklog_WithEntries(t *testing.T) {
	dir := createTestTaskDir(t)

	worklogContent := `## 2025-01-15T10:00:00Z

Started working on task one.

## 2025-01-15T14:30:00Z

Completed initial implementation.
`
	createWorklogFile(t, dir, "001", worklogContent)

	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/001/worklog", nil)
	req.SetPathValue("id", "001")
	rec := httptest.NewRecorder()

	handleWorklog(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var entries []WorklogEntryJSON
	if err := json.Unmarshal(rec.Body.Bytes(), &entries); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(entries) != 2 {
		t.Fatalf("expected 2 worklog entries, got %d", len(entries))
	}

	if entries[0].Timestamp != "2025-01-15T10:00:00Z" {
		t.Errorf("expected first timestamp 2025-01-15T10:00:00Z, got %s", entries[0].Timestamp)
	}
	if !strings.Contains(entries[0].Content, "Started working") {
		t.Errorf("expected first entry content about starting, got %q", entries[0].Content)
	}
	if !strings.Contains(entries[1].Content, "Completed initial") {
		t.Errorf("expected second entry content about completing, got %q", entries[1].Content)
	}
}

func TestHandleWorklog_TaskNotFound(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks/999/worklog", nil)
	req.SetPathValue("id", "999")
	rec := httptest.NewRecorder()

	handleWorklog(dp)(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestHandleWorklog_EmptyID(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/tasks//worklog", nil)
	// Don't set path value to simulate empty ID
	rec := httptest.NewRecorder()

	handleWorklog(dp)(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

// handleFileUpdateError tests

func TestHandleFileUpdateError_ValidationError(t *testing.T) {
	rec := httptest.NewRecorder()
	err := fmt.Errorf("no valid frontmatter found in file")
	handleFileUpdateError(rec, err)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}

	var resp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if !strings.Contains(resp.Error, "no valid frontmatter") {
		t.Errorf("expected error message about frontmatter, got %q", resp.Error)
	}
}

func TestHandleFileUpdateError_OtherError(t *testing.T) {
	rec := httptest.NewRecorder()
	err := fmt.Errorf("permission denied")
	handleFileUpdateError(rec, err)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d", rec.Code)
	}

	var resp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if resp.Error != "failed to update task file" {
		t.Errorf("expected generic error message, got %q", resp.Error)
	}
	if len(resp.Details) != 1 || resp.Details[0] != "permission denied" {
		t.Errorf("expected detail 'permission denied', got %v", resp.Details)
	}
}

func TestHandleSearch_CaseInsensitive(t *testing.T) {
	dir := createTestTaskDir(t)
	dp := NewDataProvider(dir, false)

	req := httptest.NewRequest(http.MethodGet, "/api/search?q=TASK", nil)
	rec := httptest.NewRecorder()

	handleSearch(dp)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var results []search.Result
	if err := json.Unmarshal(rec.Body.Bytes(), &results); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}

	if len(results) != 2 {
		t.Fatalf("expected 2 results for case-insensitive search, got %d", len(results))
	}
}

// --- Project-aware endpoint tests ---

func createProjectTaskDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	task := `---
id: "P01"
title: "Project Task"
status: pending
priority: low
---
# Project Task
`
	os.WriteFile(filepath.Join(dir, "P01-project-task.md"), []byte(task), 0644)
	return dir
}

// setupProjectMiddleware wraps a handler with the project middleware using the given resolver.
func setupProjectMiddleware(resolver *ProjectResolver, handler http.Handler) http.Handler {
	return projectMiddleware(resolver, handler)
}

func TestHandleProjects_ReturnsList(t *testing.T) {
	projects := []ProjectEntry{
		{ID: "alpha", Name: "Alpha", Path: "/tmp/alpha"},
		{ID: "beta", Name: "Beta", Path: "/tmp/beta"},
	}
	listFn := func() ([]ProjectEntry, error) { return projects, nil }

	req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
	rec := httptest.NewRecorder()

	handleProjects(listFn)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result []ProjectEntry
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(result) != 2 {
		t.Fatalf("expected 2 projects, got %d", len(result))
	}
	if result[0].ID != "alpha" || result[1].ID != "beta" {
		t.Fatalf("unexpected project IDs: %v", result)
	}
}

func TestHandleProjects_NilLoader(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
	rec := httptest.NewRecorder()

	handleProjects(nil)(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result []ProjectEntry
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(result) != 0 {
		t.Fatalf("expected empty list, got %d", len(result))
	}
}

func TestHandleTasks_WithProject(t *testing.T) {
	defaultDir := createTestTaskDir(t)
	projectDir := createProjectTaskDir(t)

	defaultDP := NewDataProvider(defaultDir, false)
	resolver := NewProjectResolver(func(id string) (string, []PhaseInfo, error) {
		if id == "proj-a" {
			return projectDir, nil, nil
		}
		return "", nil, ErrProjectNotFound
	}, false, worktree.Builder{})

	handler := setupProjectMiddleware(resolver, handleTasks(defaultDP))

	// With ?project=proj-a, should return project tasks.
	req := httptest.NewRequest(http.MethodGet, "/api/tasks?project=proj-a", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var tasks []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &tasks); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(tasks) != 1 {
		t.Fatalf("expected 1 project task, got %d", len(tasks))
	}
	if tasks[0]["id"] != "P01" {
		t.Fatalf("expected task id P01, got %v", tasks[0]["id"])
	}
}

func TestHandleTasks_WithoutProject_ReturnsDefault(t *testing.T) {
	defaultDir := createTestTaskDir(t)
	defaultDP := NewDataProvider(defaultDir, false)
	resolver := NewProjectResolver(func(_ string) (string, []PhaseInfo, error) {
		return "", nil, ErrProjectNotFound
	}, false, worktree.Builder{})

	handler := setupProjectMiddleware(resolver, handleTasks(defaultDP))

	// Without ?project=, should return default tasks.
	req := httptest.NewRequest(http.MethodGet, "/api/tasks", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var tasks []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &tasks); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(tasks) != 2 {
		t.Fatalf("expected 2 default tasks, got %d", len(tasks))
	}
}

func TestProjectNotFound_Returns404(t *testing.T) {
	defaultDir := createTestTaskDir(t)
	defaultDP := NewDataProvider(defaultDir, false)
	resolver := NewProjectResolver(func(_ string) (string, []PhaseInfo, error) {
		return "", nil, ErrProjectNotFound
	}, false, worktree.Builder{})

	handler := setupProjectMiddleware(resolver, handleTasks(defaultDP))

	req := httptest.NewRequest(http.MethodGet, "/api/tasks?project=nonexistent", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if !strings.Contains(errResp.Error, "nonexistent") {
		t.Fatalf("expected error to mention project id, got %q", errResp.Error)
	}
}

func TestHandleConfig_WithProject(t *testing.T) {
	defaultPhases := []PhaseInfo{{ID: "default-phase", Name: "Default Phase"}}
	projectPhases := []PhaseInfo{{ID: "proj-phase", Name: "Project Phase"}}

	projectDir := createProjectTaskDir(t)
	resolver := NewProjectResolver(func(id string) (string, []PhaseInfo, error) {
		if id == "proj-a" {
			return projectDir, projectPhases, nil
		}
		return "", nil, ErrProjectNotFound
	}, false, worktree.Builder{})

	cfg := Config{ReadOnly: false, Version: "test", Phases: defaultPhases}
	handler := setupProjectMiddleware(resolver, handleConfig(cfg, nil))

	// With ?project=proj-a, should return project phases.
	req := httptest.NewRequest(http.MethodGet, "/api/config?project=proj-a", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(result.Phases) != 1 || result.Phases[0].ID != "proj-phase" {
		t.Fatalf("expected project phases, got %v", result.Phases)
	}
}

func TestHandleConfig_WithoutProject_ReturnsDefault(t *testing.T) {
	defaultPhases := []PhaseInfo{{ID: "default-phase", Name: "Default Phase"}}
	cfg := Config{ReadOnly: false, Version: "test", Phases: defaultPhases}

	handler := setupProjectMiddleware(nil, handleConfig(cfg, nil))

	req := httptest.NewRequest(http.MethodGet, "/api/config", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var result ConfigResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if len(result.Phases) != 1 || result.Phases[0].ID != "default-phase" {
		t.Fatalf("expected default phases, got %v", result.Phases)
	}
}

func TestHandleBoard_WithProject(t *testing.T) {
	projectDir := createProjectTaskDir(t)
	defaultDir := createTestTaskDir(t)

	defaultDP := NewDataProvider(defaultDir, false)
	defaultPhases := []PhaseInfo{{ID: "default-phase"}}

	resolver := NewProjectResolver(func(id string) (string, []PhaseInfo, error) {
		if id == "proj-a" {
			return projectDir, []PhaseInfo{{ID: "proj-phase"}}, nil
		}
		return "", nil, ErrProjectNotFound
	}, false, worktree.Builder{})

	handler := setupProjectMiddleware(resolver, handleBoard(defaultDP, defaultPhases, effort.Default()))

	req := httptest.NewRequest(http.MethodGet, "/api/board?project=proj-a", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var result []board.JSONGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	// Should contain project task P01, not default tasks 001/002.
	found := false
	for _, g := range result {
		for _, task := range g.Tasks {
			if task.ID == "P01" {
				found = true
			}
		}
	}
	if !found {
		t.Fatal("expected project task P01 in board response")
	}
}

// Task ID prefix filter on board, stats and feed (TMD-014).

// createPrefixTaskDir holds one TMD task and two CON tasks in the same phase.
func createPrefixTaskDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	for _, tk := range []struct{ id, status string }{
		{"TMD-001", "pending"},
		{"CON-001", "completed"},
		{"CON-002", "pending"},
	} {
		body := fmt.Sprintf("---\nid: %q\ntitle: %q\nstatus: %s\nphase: alpha\n---\n# %s\n", tk.id, tk.id, tk.status, tk.id)
		if err := os.WriteFile(filepath.Join(dir, tk.id+"-task.md"), []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestMatchesTaskPrefix(t *testing.T) {
	cases := []struct {
		id, prefix string
		want       bool
	}{
		{"anything", "", true},
		{"009", "", true},
		{"TMD-012", "TMD-", true},
		{"tmd-012", "TMD-", false},
		{"TMD-012", "tmd-", false},
		{"CON-003", "TMD-", false},
		{"TMD-", "TMD-", false},
		{"TMD-009b", "TMD-", false},
		{"TMD-009-extra", "TMD-", false},
		{"WEB2-001", "WEB2-", false},
		{"009", "TMD-", false},
	}
	for _, c := range cases {
		if got := matchesTaskPrefix(c.id, c.prefix); got != c.want {
			t.Errorf("matchesTaskPrefix(%q, %q) = %v, want %v", c.id, c.prefix, got, c.want)
		}
	}
}

func boardCounts(t *testing.T, dp *DataProvider, query string) map[string]int {
	t.Helper()
	rec := httptest.NewRecorder()
	handleBoard(dp, nil, effort.Default())(rec, httptest.NewRequest(http.MethodGet, "/api/board?"+query, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body)
	}
	var groups []board.JSONGroup
	if err := json.Unmarshal(rec.Body.Bytes(), &groups); err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, g := range groups {
		if g.Count != len(g.Tasks) {
			t.Errorf("group %q count %d != %d cards", g.Group, g.Count, len(g.Tasks))
		}
		counts[g.Group] = g.Count
	}
	return counts
}

func TestHandleBoard_PrefixScopesCardsAndCounts(t *testing.T) {
	dp := NewDataProvider(createPrefixTaskDir(t), false)

	got := boardCounts(t, dp, "groupBy=status&phase=alpha&prefix=TMD-")
	if want := map[string]int{"pending": 1, "completed": 0}; !reflect.DeepEqual(got, want) {
		t.Errorf("TMD- board = %v, want %v", got, want)
	}

	// An empty subset keeps the columns, each at zero.
	if got, want := boardCounts(t, dp, "groupBy=status&prefix=ZZZ-"), (map[string]int{"pending": 0, "completed": 0}); !reflect.DeepEqual(got, want) {
		t.Errorf("empty subset board = %v, want %v", got, want)
	}

	want := map[string]int{"pending": 2, "completed": 1}
	if got := boardCounts(t, dp, "groupBy=status"); !reflect.DeepEqual(got, want) {
		t.Errorf("all prefixes board = %v, want %v", got, want)
	}
}

func statsFor(t *testing.T, dp *DataProvider, query string) metrics.Metrics {
	t.Helper()
	rec := httptest.NewRecorder()
	handleStats(dp)(rec, httptest.NewRequest(http.MethodGet, "/api/stats?"+query, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var m metrics.Metrics
	if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func TestHandleStats_PrefixScopesTotalsAndPhases(t *testing.T) {
	dp := NewDataProvider(createPrefixTaskDir(t), false)

	m := statsFor(t, dp, "phase=alpha&prefix=TMD-")
	if m.TotalTasks != 1 || m.TasksByPhase["alpha"] != 1 || m.TasksByStatus["completed"] != 0 {
		t.Errorf("TMD- stats = total %d phases %v statuses %v, want 1 task", m.TotalTasks, m.TasksByPhase, m.TasksByStatus)
	}
	if m := statsFor(t, dp, "prefix=ZZZ-"); m.TotalTasks != 0 || len(m.TasksByPhase) != 0 {
		t.Errorf("empty subset stats = %+v, want zero", m)
	}
	if m := statsFor(t, dp, ""); m.TotalTasks != 3 || m.TasksByPhase["alpha"] != 3 {
		t.Errorf("all prefixes stats = total %d phases %v, want 3", m.TotalTasks, m.TasksByPhase)
	}
}

func TestHandleFeed_PrefixDropsUnrelatedBeforeLimit(t *testing.T) {
	dir := t.TempDir()
	// The CON entry is the most recent; limit=1 must still return the TMD one.
	for id, ts := range map[string]string{"CON-001": "2099-01-02T10:00:00Z", "TMD-001": "2099-01-01T10:00:00Z"} {
		wl := filepath.Join(dir, "sub", ".worklogs")
		if err := os.MkdirAll(wl, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(wl, id+".md"), []byte("## "+ts+"\n\nnote for "+id+"\n"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	dp := NewDataProvider(dir, false)

	feedIDs := func(query string) []string {
		rec := httptest.NewRecorder()
		handleFeed(dp)(rec, httptest.NewRequest(http.MethodGet, "/api/feed?source=worklog&"+query, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body)
		}
		var entries []map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &entries); err != nil {
			t.Fatal(err)
		}
		ids := []string{}
		for _, e := range entries {
			ids = append(ids, e["taskID"].(string))
		}
		return ids
	}

	if got := feedIDs("limit=1&prefix=TMD-"); !reflect.DeepEqual(got, []string{"TMD-001"}) {
		t.Errorf("TMD- limit 1 = %v, want [TMD-001]", got)
	}
	if got := feedIDs("limit=1&prefix=ZZZ-"); len(got) != 0 {
		t.Errorf("empty subset = %v, want none", got)
	}
	if got := feedIDs("limit=1"); !reflect.DeepEqual(got, []string{"CON-001"}) {
		t.Errorf("all prefixes limit 1 = %v, want [CON-001]", got)
	}
}

func TestFilterFeedByPrefix(t *testing.T) {
	entries := []feed.FeedEntry{
		{Message: "con only", TaskID: "CON-001"},
		{Message: "file names tmd", Files: []feed.FileChange{{TaskID: "CON-002"}, {TaskID: "TMD-001"}}},
		{Message: "files all con", Files: []feed.FileChange{{TaskID: "CON-002"}}},
		{Message: "no id at all"},
		{Message: "tmd own id", TaskID: "TMD-002"},
	}
	var got []string
	for _, e := range filterFeedByPrefix(entries, "TMD-") {
		got = append(got, e.Message)
	}
	want := []string{"file names tmd", "no id at all", "tmd own id"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("filtered = %v, want %v", got, want)
	}
	if n := len(filterFeedByPrefix(entries, "")); n != len(entries) {
		t.Errorf("empty prefix kept %d of %d", n, len(entries))
	}
}
