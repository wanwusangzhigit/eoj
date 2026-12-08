import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/auth';
import { useToastStore } from '../../store/toast';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';
import { ChevronRight, Clock, MemoryStick, Code2, ChevronDown, ChevronUp, FileQuestion, RefreshCw, AlertCircle, RotateCcw, Terminal, Share2, History, GitCompare } from 'lucide-react';
import CodeMirror from '@uiw/react-codemirror';
import ClientOnly from '../../components/ClientOnly';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { useThemeStore } from '../../store/theme';
import { useSettingsStore } from '../../store/settings';
import { useSSRPage } from '../../ssr/useSSRPage';
import { t } from '../../i18n';
import './SubmissionDetail.css';

const getLangExtension = (lang: string) => {
  switch (lang) {
    case 'python': return python();
    case 'cpp': case 'c': return cpp();
    case 'java': return java();
    case 'javascript': return javascript();
    default: return python();
  }
};

interface SubmissionDetailSSRData {
  submission?: any;
  testcases?: any[];
  logs?: any[];
  history?: { id: number; language: string; status: string; score: number | null; created_at: string }[];
}

export default function SubmissionDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthStore();
  const { theme } = useThemeStore();
  const settings = useSettingsStore((s) => s.settings);
  const addToast = useToastStore((s) => s.addToast);
  const ssr = useSSRPage<SubmissionDetailSSRData>('submissionDetail');
  const firstRunRef = useRef<boolean>(true);
  const [submission, setSubmission] = useState<any>(ssr?.submission ?? null);
  const [loading, setLoading] = useState(!ssr?.submission);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expandedTestCases, setExpandedTestCases] = useState<number[]>([]);
  const [rejudging, setRejudging] = useState(false);
  const [testcases, setTestcases] = useState<any[]>(ssr?.testcases ?? []);
  const [logs, setLogs] = useState<any[]>(ssr?.logs ?? []);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [history, setHistory] = useState<{ id: number; language: string; status: string; score: number | null; created_at: string }[]>(ssr?.history ?? []);

  // Polling cleanup refs (Bug 2 fix)
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  const isPolling = (status: string) => status === 'pending' || status === 'running';

  const fetchTestcasesAndLogs = useCallback(async (submissionId: number) => {
    try {
      const [tcData, logData] = await Promise.all([
        api.getSubmissionTestcases(submissionId),
        api.getSubmissionLogs(submissionId),
      ]);
      if (!isMountedRef.current) return;
      setTestcases(tcData.testcases);
      setLogs(logData.logs);
    } catch {
      // Silently ignore — testcases/logs are supplementary data
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollingRef.current) clearTimeout(pollingRef.current);
    };
  }, []);

  const fetchSubmissionRef = useRef<() => Promise<void>>(async () => {});

  const fetchSubmission = useCallback(async () => {
    if (!id) return;
    try {
      const data = await api.getSubmission(parseInt(id));
      if (!isMountedRef.current) return;
      setSubmission(data.submission);
      setLoadError(null);

      if (isPolling(data.submission.status)) {
        pollingRef.current = setTimeout(() => fetchSubmissionRef.current(), 3000);
      } else {
        // Judging finished — fetch detailed testcases and logs
        fetchTestcasesAndLogs(data.submission.id);
      }
    } catch {
      if (!isMountedRef.current) return;
      setLoadError(t('submissionDetail.loadError'));
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [id, fetchTestcasesAndLogs]);

  useEffect(() => {
    fetchSubmissionRef.current = fetchSubmission;
  }, [fetchSubmission]);

  useEffect(() => {
    // SSR 已注入提交数据则跳过首次拉取
    if (ssr?.submission && firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    firstRunRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchSubmission();
  }, [fetchSubmission, ssr]);

  // 拉取同题历史提交(用于「提交历史对比」面板)
  useEffect(() => {
    if (!id) return;
    // SSR 已注入 history 时跳过
    if (ssr?.history) return;
    api.getSubmissionHistory(parseInt(id))
      .then((d) => { if (isMountedRef.current) setHistory(d.history || []); })
      .catch(() => { /* ignore */ });
  }, [id, ssr]);

  const toggleTestCase = (index: number) => {
    setExpandedTestCases(prev =>
      prev.includes(index)
        ? prev.filter(i => i !== index)
        : [...prev, index]
    );
  };

  const handleRejudge = async () => {
    if (!submission || rejudging) return;
    setRejudging(true);
    try {
      await api.rejudgeSubmission(submission.id);
      fetchSubmission();
    } catch {
      addToast('error', t('submissionDetail.rejudgeFailed'));
    } finally {
      setRejudging(false);
    }
  };

  // 创建代码分享短链并复制链接
  const [sharing, setSharing] = useState(false);
  const handleShare = async () => {
    if (!submission || sharing) return;
    setSharing(true);
    try {
      const result = await api.createCodeShare(submission.id, undefined, 24);
      const url = `${window.location.origin}/shares/${result.token}`;
      navigator.clipboard?.writeText(url).then(() => {
        addToast('success', t('submissionDetail.shareCopied'));
      }).catch(() => {
        addToast('success', url);
      });
    } catch (e: any) {
      addToast('error', e.message || t('common.error'));
    } finally {
      setSharing(false);
    }
  };

  const isAdmin = user && (user.role === 'admin' || user.role === 'super_admin');

  if (!user) {
    return (
      <div className="empty-page">
        <h2>{t('submissionDetail.pleaseLogin')}</h2>
      </div>
    );
  }

  if (loading) {
    return <LoadingSpinner message={t('submissionDetail.loadingSubmission')} />;
  }

  if (loadError) {
    return (
      <div className="submission-detail-page">
        <div className="error-banner">
          <AlertCircle size={16} />
          <span>{loadError}</span>
          <button className="btn btn-secondary btn-sm" onClick={fetchSubmission}>
            <RefreshCw size={14} /> {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  if (!submission) {
    return <EmptyState icon={FileQuestion} title={t('submissionDetail.notFound')} />;
  }

  const isStillPolling = isPolling(submission.status);

  return (
    <div className="submission-detail-page">
      <div className="breadcrumb">
        <Link to="/submissions">{t('submissions.title')}</Link>
        <ChevronRight size={14} />
        <span>#{submission.id}</span>
      </div>

      <div className="submission-header">
        <h1>{t('submissionDetail.title')} #{submission.id}</h1>
        <div className="submission-header-actions">
          <StatusBadge status={submission.status} />
          {isAdmin && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={handleRejudge}
              disabled={rejudging}
            >
              <RotateCcw size={14} /> {rejudging ? t('submissionDetail.rejudging') : t('submissionDetail.rejudge')}
            </button>
          )}
          {user && submission.user_id === user.id && (
            <button className="btn btn-secondary btn-sm" onClick={handleShare} disabled={sharing}>
              <Share2 size={14} /> {sharing ? t('common.loading') : t('submissionDetail.share')}
            </button>
          )}
        </div>
      </div>

      <div className="submission-info-grid">
        {submission.username && (
          <div className="info-card">
            <label>{t('submissionDetail.user')}</label>
            <Link to={`/users/${submission.user_id}`}>{submission.username}</Link>
          </div>
        )}
        <div className="info-card">
          <label>{t('submissionDetail.problem')}</label>
          {submission.team_id ? (
            <Link to={`/team/${submission.team_id}/problem/${submission.problem_id}`}>{submission.problem_title}</Link>
          ) : (
            <Link to={`/problems/${submission.problem_slug}`}>{submission.problem_title}</Link>
          )}
        </div>
        <div className="info-card">
          <label>{t('submissionDetail.language')}</label>
          <span>{submission.language}</span>
        </div>
        <div className="info-card">
          <label>{t('submissionDetail.score')}</label>
          <span className="score-value">{submission.score || 0}</span>
        </div>
        <div className="info-card">
          <label><Clock size={14} /> {t('submissionDetail.time')}</label>
          <span>{submission.time_used ? `${submission.time_used}ms` : '-'}</span>
        </div>
        <div className="info-card">
          <label><MemoryStick size={14} /> {t('submissionDetail.memory')}</label>
          <span>{submission.memory_used ? `${submission.memory_used}KB` : '-'}</span>
        </div>
        <div className="info-card">
          <label>{t('submissionDetail.submitted')}</label>
          <span>{new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(submission.created_at))}</span>
        </div>
      </div>

      {/* 提交历史对比 */}
      {history.length > 1 && (
        <div className="submission-history">
          <h2><History size={18} /> {t('submissionDetail.history')}</h2>
          <div className="history-table">
            <div className="history-row history-header">
              <span className="hist-col-id">#</span>
              <span className="hist-col-status">{t('submissionDetail.status')}</span>
              <span className="hist-col-score">{t('submissionDetail.score')}</span>
              <span className="hist-col-lang">{t('submissionDetail.language')}</span>
              <span className="hist-col-time">{t('submissionDetail.submitted')}</span>
              <span className="hist-col-action">{t('submissionDetail.historyCompare')}</span>
            </div>
            {history.map((h) => {
              const isCurrent = h.id === submission.id;
              return (
                <div key={h.id} className={`history-row ${isCurrent ? 'current' : ''}`}>
                  <span className="hist-col-id">
                    {isCurrent ? <strong>#{h.id}</strong> : <Link to={`/submissions/${h.id}`}>#{h.id}</Link>}
                    {isCurrent && <span className="history-current-badge">{t('submissionDetail.historyCurrent')}</span>}
                  </span>
                  <span className="hist-col-status">
                    <StatusBadge status={h.status} />
                  </span>
                  <span className="hist-col-score">{h.score ?? '-'}</span>
                  <span className="hist-col-lang">{h.language}</span>
                  <span className="hist-col-time">{new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(h.created_at))}</span>
                  <span className="hist-col-action">
                    {!isCurrent && (
                      <Link to={`/submissions/compare/${h.id}/${submission.id}`} className="btn-text-sm" title={t('submissionDetail.historyCompare')}>
                        <GitCompare size={13} /> {t('submissionDetail.historyCompare')}
                      </Link>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Testcase Results Table */}
      {!isStillPolling && testcases.length > 0 && (
        <div className="testcase-results">
          <h2>{t('submissionDetail.testResults')}</h2>
          <div className="testcase-table-wrapper">
            <table className="testcase-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('submissionDetail.status')}</th>
                  <th>{t('submissionDetail.time')}</th>
                  <th>{t('submissionDetail.memory')}</th>
                  <th>{t('submissionDetail.score')}</th>
                  <th>{t('submissionDetail.detail')}</th>
                </tr>
              </thead>
              <tbody>
                {testcases.map((tc: any, idx: number) => {
                  const isExpanded = expandedTestCases.includes(idx);
                  return (
                    <tr key={tc.id || idx} className={`testcase-row ${tc.status === 'accepted' ? 'passed' : 'failed'}`}>
                      <td className="tc-idx">{idx + 1}</td>
                      <td><StatusBadge status={tc.status} /></td>
                      <td>{tc.time_used || 0}ms</td>
                      <td>{tc.memory_used || 0}KB</td>
                      <td className="score-value">{tc.score || 0}</td>
                      <td>
                        {tc.detail ? (
                          <div className="tc-detail-cell">
                            <span
                              className="tc-detail-toggle"
                              onClick={() => toggleTestCase(idx)}
                            >
                              {tc.detail.length > 80
                                ? isExpanded ? tc.detail : tc.detail.slice(0, 80) + '...'
                                : tc.detail}
                              {tc.detail.length > 80 && (
                                isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />
                              )}
                            </span>
                          </div>
                        ) : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Fallback: old-style details JSON when testcases table is empty */}
      {!isStillPolling && testcases.length === 0 && (() => {
        let details: any[] = [];
        try { details = JSON.parse(submission.details || '[]'); } catch { /* ignore malformed JSON */ }
        return details.length > 0 ? (
          <div className="testcase-results">
            <h2>{t('submissionDetail.testResults')}</h2>
            <div className="testcase-list">
              {details.map((tc: any, idx: number) => {
                const isExpanded = expandedTestCases.includes(idx);
                return (
                  <div
                    key={idx}
                    className={`testcase-item ${tc.status === 'accepted' ? 'passed' : 'failed'}`}
                  >
                    <div className="tc-header" onClick={() => toggleTestCase(idx)}>
                      <div className="tc-header-left">
                        <span className="tc-name">{t('submissionDetail.testcase')} {idx + 1}</span>
                        <StatusBadge status={tc.status} />
                      </div>
                      <div className="tc-details">
                        {tc.time_used != null && <span>{t('submissions.time')}: {tc.time_used}ms</span>}
                        {tc.memory_used != null && <span>{t('submissions.memory')}: {tc.memory_used}KB</span>}
                        {tc.score !== undefined && <span>{t('submissions.score')}: {tc.score}</span>}
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="tc-content">
                        {tc.input && (
                          <div className="tc-section">
                            <label>{t('submissionDetail.input')}</label>
                            <pre>{tc.input}</pre>
                          </div>
                        )}
                        {tc.expected_output && (
                          <div className="tc-section">
                            <label>{t('submissionDetail.expected')}</label>
                            <pre>{tc.expected_output}</pre>
                          </div>
                        )}
                        {tc.actual_output && (
                          <div className="tc-section">
                            <label>{t('submissionDetail.actual')}</label>
                            <pre>{tc.actual_output}</pre>
                          </div>
                        )}
                        {tc.error_output && (
                          <div className="tc-section error">
                            <label>{t('submissionDetail.error')}</label>
                            <pre>{tc.error_output}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null;
      })()}

      {/* Judge Logs Collapsible Panel */}
      {!isStillPolling && logs.length > 0 && (
        <div className="judge-logs-section">
          <div className="judge-logs-header" onClick={() => setLogsExpanded(!logsExpanded)}>
            <h2><Terminal size={18} /> {t('submissionDetail.judgeLogs')}</h2>
            {logsExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
          {logsExpanded && (
            <div className="judge-logs-content">
              {logs.map((log: any) => (
                <div key={log.id} className={`judge-log-item log-${log.log_type}`}>
                  <span className="log-type-badge">{log.log_type}</span>
                  <span className="log-message">{log.message}</span>
                  <span className="log-time">{log.created_at}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="source-code-section">
        <h2><Code2 size={18} /> {t('submissionDetail.sourceCode')}</h2>
        <div className="source-code-editor">
          <ClientOnly>
            <CodeMirror
              value={submission.source_code}
              height="auto"
              theme={theme === 'dark' ? oneDark : undefined}
              extensions={[getLangExtension(submission.language)]}
              readOnly={true}
              style={{ fontSize: `${settings.editor_font_size || 14}px` }}
              basicSetup={{ lineNumbers: true, foldGutter: false }}
            />
          </ClientOnly>
        </div>
      </div>
    </div>
  );
}
