// ECOSYSTEM_AUDIT_PLAN rule 1 (11-29): the numbers this package shares with the backend, in one place. The backend's
// own constants are the truth; backend/tests/unit/limits-parity.test.ts reads this file and fails when a number here
// differs from the backend's (the hook once sent what the server refused, and a tool once took 600 minutes the
// server's 1440 did not match).
//
// Each line is `name: number, // backend: <file> <CONSTANT>`; the parity test reads that comment.
export const LIMITS = {
    sessionMinutes: 1440, // backend: services/learningDb/sessions.service.ts MINUTES_MAX
    sessionTitle: 200, // backend: services/learningDb/sessions.service.ts SESSION_TITLE_MAX
    commit: 200, // backend: services/learningDb/sessions.service.ts COMMIT_MAX
    commitsKept: 10, // backend: services/learningDb/sessions.service.ts COMMITS_KEPT
    branch: 120, // backend: services/learningDb/sessions.service.ts BRANCH_MAX
    problem: 200, // backend: services/learningDb/sessions.service.ts PROBLEM_MAX
    url: 500, // backend: services/learningDb/sessions.service.ts URL_MAX
    nextStep: 300, // backend: services/learningDb/sessions.service.ts NEXT_STEP_MAX
    weakSpot: 160, // backend: services/learningDb/sessions.service.ts WEAK_SPOT_MAX_CHARS
    dailyBudgetMin: 120, // backend: services/learning/plan.ts DAILY_BUDGET_MAX
    workLine: 160, // backend: services/buddy/work.ts WORK_LINE_MAX
} as const;
