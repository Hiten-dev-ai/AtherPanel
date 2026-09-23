import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Sparkles,
  Users,
} from "lucide-react";
import { date, mutate, useResource } from "../api";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Modal,
  Toggle,
  useUI,
} from "../ui";
type Diagnosis = {
  summary: string;
  likelyCause: string;
  confidence: string;
  evidence: string[];
  steps: string[];
  needsRestart: boolean;
  model: string;
  at: string;
};
type Issue = {
  id: string;
  title: string;
  description: string;
  evidence: string;
  kind: string;
  severity: string;
  status: string;
  createdAt: string;
  diagnosis?: Diagnosis;
  aiState: string;
  aiError?: string;
};
export default function Issues({ go }: { go: (route: string) => void }) {
  const [resolved, setResolved] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const r = useResource<{
      issues: Issue[];
      ai: {
        enabled: boolean;
        hasKey: boolean;
        usedToday: number;
        dailyLimit: number;
      };
    }>(`/api/v2/issues${resolved ? "?resolved=1" : ""}`, 10000),
    players = useResource<{ online: string[]; onlineCount: number }>(
      "/api/v2/online-players",
      15000,
    ),
    { act, run } = useUI();
  const issue = r.data?.issues.find((i) => i.id === selected),
    active = r.data?.issues.filter((i) => i.status === "active") || [];
  function report() {
    act({
      title: "Report an issue",
      fields: [
        { name: "title", label: "What is wrong?" },
        { name: "description", label: "What happened?" },
      ],
      submit: "Report issue",
      onSubmit: (v) => mutate("/api/v2/issues", v),
      after: r.reload,
    });
  }
  async function diagnose(id: string) {
    setBusy(true);
    setError("");
    try {
      await mutate(`/api/v2/issues/${id}/diagnose`);
      await r.reload();
    } catch (e) {
      setError((e as Error).message);
      await r.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="dashboard-activity">
      <Card className="issues-card">
        <div className="card-heading">
          <h2>
            <AlertTriangle size={17} />
            Active issues <span className="issue-count">{active.length}</span>
          </h2>
          <Button onClick={report}>Report issue</Button>
        </div>
        <ErrorBox error={r.error} retry={r.reload} />
        <div className="issue-options">
          <Toggle
            label="Show resolved"
            checked={resolved}
            onChange={setResolved}
          />
        </div>
        {!r.data && !r.error ? (
          <p className="muted">Checking server health...</p>
        ) : !r.data?.issues.length ? (
          <Empty
            title="No active issues"
            detail="Crashes, server errors and software updates appear here."
          />
        ) : (
          <div className="issue-list">
            {r.data.issues.map((i) => (
              <button
                className={`issue-row ${i.severity}`}
                key={i.id}
                onClick={() => {
                  setSelected(i.id);
                  setError("");
                }}
              >
                <span className="issue-indicator" />
                <span>
                  <strong>{i.title}</strong>
                  <small>
                    {i.status === "resolved"
                      ? "Resolved"
                      : i.aiState === "running"
                        ? "Gemini is diagnosing this issue..."
                        : i.diagnosis
                          ? "AI diagnosis ready"
                          : i.description}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
      </Card>
      <Card className="dashboard-players">
        <div className="card-heading">
          <h2>
            <Users size={17} />
            Players online
          </h2>
          <Badge>{players.data?.onlineCount ?? 0}</Badge>
        </div>
        <ErrorBox error={players.error} retry={players.reload} />
        {players.data?.online.length ? (
          <div className="simple-player-list">
            {players.data.online.map((name) => (
              <div key={name}>
                <span className="connection-dot online" />
                <strong>{name}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">
            {players.loading ? "Loading players..." : "No players online."}
          </p>
        )}
        <Button kind="quiet" onClick={() => go("players")}>
          Manage players
          <ChevronRight size={15} />
        </Button>
      </Card>
      {issue && (
        <Modal
          title={issue.title}
          close={() => setSelected(null)}
          wide
          busy={busy}
        >
          <div className="modal-body issue-detail">
            <div className="inline-meta">
              <Badge>{issue.severity}</Badge>
              <span className="muted">{date(issue.createdAt)}</span>
            </div>
            <p>{issue.description}</p>
            {issue.diagnosis ? (
              <section className="ai-diagnosis">
                <h3>
                  <Sparkles size={17} />
                  AI diagnosis
                </h3>
                <p>{issue.diagnosis.summary}</p>
                <p>
                  <strong>Likely cause:</strong> {issue.diagnosis.likelyCause}
                </p>
                <Badge>Confidence: {issue.diagnosis.confidence}</Badge>
                <h3>Suggested steps</h3>
                <ol>
                  {issue.diagnosis.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                {issue.diagnosis.needsRestart && (
                  <p className="notice">
                    These suggested changes may require a server restart.
                  </p>
                )}
                <small className="muted">
                  Generated by {issue.diagnosis.model}. Review the diagnosis
                  before making changes.
                </small>
              </section>
            ) : (
              issue.kind !== "update" && (
                <div className="ai-diagnosis">
                  <p className="muted">
                    Gemini can review the captured evidence and suggest likely
                    causes and next steps.
                  </p>
                  <Button
                    busy={busy || issue.aiState === "running"}
                    disabled={!r.data?.ai.enabled || !r.data.ai.hasKey}
                    onClick={() => void diagnose(issue.id)}
                  >
                    <Sparkles size={15} />
                    Diagnose with Gemini
                  </Button>
                  {!r.data?.ai.enabled && (
                    <Button
                      kind="quiet"
                      onClick={() => {
                        setSelected(null);
                        go("settings/ai");
                      }}
                    >
                      Configure AI diagnosis
                    </Button>
                  )}
                </div>
              )
            )}
            <ErrorBox error={error || issue.aiError || ""} />
            {issue.evidence && (
              <details className="issue-evidence">
                <summary>Captured evidence</summary>
                <pre>{issue.evidence}</pre>
              </details>
            )}
          </div>
          <div className="modal-footer">
            <Button onClick={() => setSelected(null)}>Close</Button>
            {issue.kind === "update" && (
              <Button
                kind="primary"
                onClick={() => {
                  setSelected(null);
                  go("server-settings/software");
                }}
              >
                View update
                <ChevronRight size={15} />
              </Button>
            )}
            <Button
              onClick={async () => {
                setBusy(true);
                await run(
                  () =>
                    mutate(
                      `/api/v2/issues/${issue.id}`,
                      {
                        status:
                          issue.status === "active" ? "resolved" : "active",
                      },
                      "PATCH",
                    ),
                  issue.status === "active"
                    ? "Issue resolved."
                    : "Issue reopened.",
                );
                await r.reload();
                setBusy(false);
                setSelected(null);
              }}
              busy={busy}
            >
              <Check size={15} />
              {issue.status === "active" ? "Mark resolved" : "Reopen issue"}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
