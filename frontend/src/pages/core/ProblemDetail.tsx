import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/auth';
import { useSettingsStore } from '../../store/settings';
import CodeMirror from '@uiw/react-codemirror';
import ClientOnly from '../../components/ClientOnly';
import ImageUploadButton from '../../components/ImageUploadButton';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { useThemeStore } from '../../store/theme';
import { useToastStore } from '../../store/toast';
import StatusBadge from '../../components/StatusBadge';
import Captcha, { type CaptchaHandle } from '../../components/Captcha';
import { Send, Clock, MemoryStick, ChevronLeft, ChevronRight, Tag, Heart, CheckCircle, XCircle, AlertCircle, Users, BookOpen, MessageSquare, ThumbsUp, Eye, Plus, X, Sparkles, Flag, Save, Trash2 } from 'lucide-react';
import { LANGUAGES, LANGUAGE_TEMPLATES } from '../../constants';
import { getSiteConfig } from '../../hooks/useSiteConfig';
import RatingBadge from '../../components/RatingBadge';
import SafeHTML from '../../components/SafeHTML';
import { t } from '../../i18n';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useSSRPage } from '../../ssr/useSSRPage';
import './ProblemDetail.css';

const DRAFT_KEY = (slug: string, lang: string) => `draft:${slug}:${lang}`;

// SSR 注入数据(对应 backend/src/loaders.ts 中 problemDetail loader 的返回)
interface ProblemDetailSSRData {
  problem?: { problem?: any; sampleTestcases?: any[]; stats?: any } | null;
  related?: { problems?: any[] };
  languages?: { languages?: any[] };
  trend?: { trend?: { day: string; total: number; accepted: number }[] };
  favorite?: { is_favorited?: boolean };
  status?: { solved?: boolean; attempted?: boolean };
  submissions?: { submissions?: any[] };
}

export default function ProblemDetail() {
  const { slug, problemId, teamId, id: matchId } = useParams<{ slug?: string; problemId?: string; teamId?: string; id?: string }>();
  // 上下文:公开比赛题 /match/:id/problem/:problemId → matchId+problemId
  //        团队私有题 /team/:teamId/problem/:problemId → teamId+problemId
  //        团队比赛题 /team/:teamId/match/:matchId/problem/:problemId → teamId+matchId+problemId
  const isTeamProblem = !!teamId && !!problemId && !matchId;
  const isTeamContestProblem = !!teamId && !!matchId && !!problemId;
  const isContestProblem = !!matchId && !!problemId && !teamId;
  const problemKey = slug || problemId || '';
  const draftKey = slug || `p${problemId || matchId}`;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { theme } = useThemeStore();
  // SSR 注入数据(对应 backend/src/loaders.ts 中 problemDetail loader 的返回)。
  // 团队私有题 / 团队比赛题目 / 比赛题目变体的 loader 也统一写入 pageKey 'problemDetail'
  // 并返回 {problem, ...} 形状,与公开题数据结构一致,因此此处可直接消费全部变体的 SSR 数据。
  const ssr = useSSRPage<ProblemDetailSSRData>('problemDetail');
  const ssrFirstRunRef = useRef<boolean>(true);
  const [problem, setProblem] = useState<any>(ssr?.problem?.problem ?? null);
  const [sampleTestcases, setSampleTestcases] = useState<any[]>(ssr?.problem?.sampleTestcases ?? []);
  const preferredLanguage = getSiteConfig()?.editor?.default_language;
  const initialLang = preferredLanguage && LANGUAGE_TEMPLATES[preferredLanguage] ? preferredLanguage : 'python';
  const [language, setLanguage] = useState(initialLang);
  const [sourceCode, setSourceCode] = useState(LANGUAGE_TEMPLATES[initialLang]);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmissionId, setLastSubmissionId] = useState<number | null>(null);
  const [lastStatus, setLastStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(!ssr);
  const [loadError, setLoadError] = useState('');
  const [contestAccessDenied, setContestAccessDenied] = useState<{ reason: string; contestId?: number | string } | null>(null);
  const [, setServerOffsetMs] = useState<number>(0);
  const [isFavorited, setIsFavorited] = useState<boolean>(!!ssr?.favorite?.is_favorited);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [submissionStatus, setSubmissionStatus] = useState<'none' | 'accepted' | 'attempted'>(
    ssr?.status ? (ssr.status.solved ? 'accepted' : ssr.status.attempted ? 'attempted' : 'none') : 'none'
  );
  const [stats, setStats] = useState<any>(ssr?.problem?.stats ?? null);
  const [trend, setTrend] = useState<{ day: string; total: number; accepted: number }[]>(ssr?.trend?.trend ?? []);
  const [recentSubmissions, setRecentSubmissions] = useState<any[]>(ssr?.submissions?.submissions ?? []);
  const [prevProblem, setPrevProblem] = useState<any>(null);
  const [nextProblem, setNextProblem] = useState<any>(null);
  const [relatedProblems, setRelatedProblems] = useState<any[]>(ssr?.related?.problems ?? []);
  const [problemLanguages, setProblemLanguages] = useState<any[]>(ssr?.languages?.languages ?? []);
  useDocumentTitle(problem?.title, problem?.description ? problem.description.slice(0, 150) : undefined);

  // ── Tab state ──
  const [activeTab, setActiveTab] = useState<'description' | 'solutions' | 'discussions' | 'notes'>('description');

  // ── Solutions state ──
  const [solutions, setSolutions] = useState<any[]>([]);
  const [solutionsPagination, setSolutionsPagination] = useState<any>({});
  const [solutionsPage, setSolutionsPage] = useState(1);
  const [solutionsSort, setSolutionsSort] = useState('newest');
  const [solutionsLoading, setSolutionsLoading] = useState(false);
  const [showSolutionForm, setShowSolutionForm] = useState(false);
  const [solutionFormTitle, setSolutionFormTitle] = useState('');
  const [solutionFormLanguage, setSolutionFormLanguage] = useState('');
  const [solutionFormContent, setSolutionFormContent] = useState('');
  const [solutionSubmitting, setSolutionSubmitting] = useState(false);

  // ── Discussions state ──
  const [discussions, setDiscussions] = useState<any[]>([]);
  const [discussionsPagination, setDiscussionsPagination] = useState<any>(null);
  const [discussionsPage, setDiscussionsPage] = useState(1);
  const [discussionsCategory, setDiscussionsCategory] = useState('all');
  const [discussionsSort, setDiscussionsSort] = useState('newest');
  const [discussionsLoading, setDiscussionsLoading] = useState(false);
  const [showDiscussionForm, setShowDiscussionForm] = useState(false);
  const [discussionFormTitle, setDiscussionFormTitle] = useState('');
  const [discussionFormCategory, setDiscussionFormCategory] = useState('general');
  const [discussionFormContent, setDiscussionFormContent] = useState('');
  const [discussionSubmitting, setDiscussionSubmitting] = useState(false);

  // ── Notes state ──
  const [note, setNote] = useState<any>(null);
  const [noteContent, setNoteContent] = useState('');
  const [noteIsPublic, setNoteIsPublic] = useState(false);
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);

  // Ref for polling cleanup (Bug 2 fix)
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  // ── AI completion state ──
  const [aiCompleting, setAiCompleting] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<string | null>(null);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiAllowedModels, setAiAllowedModels] = useState<{ model: string; display_name: string }[]>([]);
  const [aiSelectedModel, setAiSelectedModel] = useState<string>('');

  // ── Report modal state ──
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportType, setReportType] = useState('typo');
  const [reportDescription, setReportDescription] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const addToast = useToastStore((s) => s.addToast);

  // ── Captcha state (only used when captcha_submit is enabled) ──
  // Subscribe to settings object so component re-renders when settings load.
  const settings = useSettingsStore((s) => s.settings);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const captchaEnabled = settings.captcha_enabled !== 'false' && settings.captcha_submit === 'true';
  const [captchaUuid, setCaptchaUuid] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const captchaRef = useRef<CaptchaHandle>(null);
  // ── Fetch problem on slug change (separate from user-specific checks) ──
  useEffect(() => {
    // SSR 已注入数据则跳过首次拉取(避免重复请求与首屏闪烁)
    if (ssr && ssrFirstRunRef.current) {
      ssrFirstRunRef.current = false;
      return;
    }
    ssrFirstRunRef.current = false;
    if (!problemKey) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- standard fetch-on-mount pattern; setState runs after async resolves
    setLoading(true);
    let cancelled = false;

    const fetchProblem = async () => {
      try {
        if (isContestProblem && matchId && problemId) {
          // Pre-check contest status from server
          try {
            const contestData: any = await api.getContest(Number(matchId));
            if (contestData.server_time) {
              const serverMs = new Date(contestData.server_time).getTime();
              setServerOffsetMs(serverMs - Date.now());
            }
            if (contestData.effective_status === 'upcoming') {
              setLoadError(t('contests.notStarted'));
              setLoading(false);
              return;
            }
          } catch {
            // ignore and let the problem endpoint return authoritative error
          }

          const data: any = await api.getContestProblem(matchId, problemId);
          if (cancelled) return;
          setProblem(data.problem);
          setSampleTestcases(data.sampleTestcases || []);
          setStats(data.stats);
          setLoadError('');
          setContestAccessDenied(null);
        } else if (isTeamProblem && teamId && problemId) {
          const data: any = await api.getTeamProblem(Number(teamId), Number(problemId));
          if (cancelled) return;
          setProblem(data.problem);
          setSampleTestcases(data.sampleTestcases || []);
          setStats(data.stats);
          setLoadError('');
          setContestAccessDenied(null);
        } else if (isTeamContestProblem && teamId && matchId && problemId) {
          const data: any = await api.getTeamContestProblem(Number(teamId), Number(matchId), Number(problemId));
          if (cancelled) return;
          setProblem(data.problem);
          setSampleTestcases(data.sampleTestcases || []);
          setStats(data.stats);
          setLoadError('');
          setContestAccessDenied(null);
        } else if (slug) {
          const data: any = await api.getProblem(slug);
          if (cancelled) return;
          setProblem(data.problem);
          setSampleTestcases(data.sampleTestcases || []);
          setStats(data.stats);
          setLoadError('');
          setContestAccessDenied(null);
        }

        // Related info for public problems
        if (!isContestProblem && !isTeamProblem && !isTeamContestProblem && slug) {
          try {
            const rel = await api.getRelatedProblems(slug);
            if (!cancelled) setRelatedProblems(rel.problems || []);
          } catch { /* related problems optional */ }
          try {
            const langs = await api.getProblemLanguages(slug);
            if (!cancelled) setProblemLanguages(langs.languages || []);
          } catch { /* languages optional */ }
          try {
            const tr = await api.getProblemTrend(slug);
            if (!cancelled) setTrend(tr.trend || []);
          } catch { /* trend optional */ }
        }
      } catch (e: any) {
        if (cancelled) return;
        const msg = (e && e.message) ? e.message : String(e);
        if (msg.toLowerCase().includes('register')) {
          setContestAccessDenied({ reason: msg, contestId: matchId || undefined });
          setLoadError('');
        } else {
          setLoadError(msg || t('problemDetail.loadError'));
          setContestAccessDenied(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchProblem();
    return () => { cancelled = true; };
  }, [problemKey, slug, problemId, teamId, matchId, isContestProblem, isTeamProblem, isTeamContestProblem, ssr]);

  // ── Fetch user-specific data when user + problem are available ──
  useEffect(() => {
    if (!user || !problem?.id) return;
    let cancelled = false;

    api.checkFavorite(problem.id)
      .then((result) => { if (!cancelled) setIsFavorited(result.is_favorited); })
      .catch(() => {});

    api.getProblemStatus(problem.id)
      .then((result) => {
        if (cancelled) return;
        if (result.solved) setSubmissionStatus('accepted');
        else if (result.attempted) setSubmissionStatus('attempted');
        else setSubmissionStatus('none');
      })
      .catch((e) => console.error('Failed to check submission status:', e));

    api.getSubmissions({ problem_id: String(problem.id), pageSize: 5 })
      .then((data) => { if (!cancelled) setRecentSubmissions(data.submissions); })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [user, problem?.id]);

  // Fetch prev/next problem navigation
  useEffect(() => {
    if (!problem?.id) return;
    api.getProblems({ pageSize: 200 }).then((data) => {
      const problems = data.problems;
      const idx = problems.findIndex((p: any) => p.id === problem.id);
      setPrevProblem(idx > 0 ? problems[idx - 1] : null);
      setNextProblem(idx < problems.length - 1 ? problems[idx + 1] : null);
    }).catch(() => {});
  }, [problem?.id]);

  // ── Fetch solutions when tab is active ──
  useEffect(() => {
    if (activeTab !== 'solutions' || !problem?.id) return;
    const fetchSolutions = async () => {
      setSolutionsLoading(true);
      try {
        const data = await api.getSolutions({
          problem_id: problem.id,
          page: solutionsPage,
          pageSize: 10,
          sort: solutionsSort,
        });
        if (isMountedRef.current) {
          setSolutions(data.solutions);
          setSolutionsPagination(data.pagination);
        }
      } catch (e) {
        console.error('Failed to fetch solutions:', e);
      } finally {
        if (isMountedRef.current) setSolutionsLoading(false);
      }
    };
    fetchSolutions();
  }, [activeTab, problem?.id, solutionsPage, solutionsSort]);

  // ── Fetch discussions when tab is active ──
  useEffect(() => {
    if (activeTab !== 'discussions' || !problem?.id) return;
    const fetchDiscussions = async () => {
      setDiscussionsLoading(true);
      try {
        const params: any = {
          problem_id: problem.id,
          page: discussionsPage,
          pageSize: 20,
          sort: discussionsSort,
        };
        if (discussionsCategory !== 'all') {
          params.category = discussionsCategory;
        }
        const data = await api.getDiscussions(params);
        if (isMountedRef.current) {
          setDiscussions(data.discussions || []);
          setDiscussionsPagination(data.pagination || null);
        }
      } catch (e) {
        console.error('Failed to fetch discussions:', e);
      } finally {
        if (isMountedRef.current) setDiscussionsLoading(false);
      }
    };
    fetchDiscussions();
  }, [activeTab, problem?.id, discussionsPage, discussionsCategory, discussionsSort]);

  // ── Solution form submit ──
  const handleSolutionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problem?.id || !solutionFormTitle.trim() || !solutionFormContent.trim() || solutionSubmitting) return;
    setSolutionSubmitting(true);
    try {
      await api.createSolution({
        problem_id: problem.id,
        title: solutionFormTitle.trim(),
        content: solutionFormContent.trim(),
        language: solutionFormLanguage || undefined,
      });
      setShowSolutionForm(false);
      setSolutionFormTitle('');
      setSolutionFormLanguage('');
      setSolutionFormContent('');
      // Re-fetch solutions
      setSolutionsPage(1);
      const data = await api.getSolutions({ problem_id: problem.id, page: 1, pageSize: 10, sort: solutionsSort });
      setSolutions(data.solutions);
      setSolutionsPagination(data.pagination);
    } catch (e: any) {
      useToastStore.getState().addToast('error', e.message || t('common.error'));
    } finally {
      if (isMountedRef.current) setSolutionSubmitting(false);
    }
  };

  // ── Discussion form submit ──
  const handleDiscussionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problem?.id || !discussionFormTitle.trim() || !discussionFormContent.trim() || discussionSubmitting) return;
    setDiscussionSubmitting(true);
    try {
      await api.createDiscussion({
        problem_id: problem.id,
        title: discussionFormTitle.trim(),
        content: discussionFormContent.trim(),
        category: discussionFormCategory,
      });
      setShowDiscussionForm(false);
      setDiscussionFormTitle('');
      setDiscussionFormCategory('general');
      setDiscussionFormContent('');
      // Re-fetch discussions
      setDiscussionsPage(1);
      const params: any = { problem_id: problem.id, page: 1, pageSize: 20, sort: discussionsSort };
      if (discussionsCategory !== 'all') params.category = discussionsCategory;
      const data = await api.getDiscussions(params);
      setDiscussions(data.discussions || []);
      setDiscussionsPagination(data.pagination || null);
    } catch (e: any) {
      useToastStore.getState().addToast('error', e.message || t('common.error'));
    } finally {
      if (isMountedRef.current) setDiscussionSubmitting(false);
    }
  };

  // ── Fetch note when notes tab is active ──
  useEffect(() => {
    if (activeTab !== 'notes' || !user || !problem?.id) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- standard async-fetch pattern
    setNoteLoading(true);
    api.getNote(problem.id)
      .then((data: any) => {
        if (cancelled) return;
        setNote(data.note || null);
        setNoteContent(data.note?.content || '');
        setNoteIsPublic(!!data.note?.is_public);
      })
      .catch(() => {
        if (cancelled) return;
        setNote(null);
        setNoteContent('');
        setNoteIsPublic(false);
      })
      .finally(() => {
        if (!cancelled) setNoteLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, user, problem?.id]);

  // ── Note save / delete ──
  const handleNoteSave = async () => {
    if (!problem?.id || noteSaving) return;
    setNoteSaving(true);
    try {
      await api.saveNote(problem.id, noteContent, noteIsPublic);
      setNote({ content: noteContent, is_public: noteIsPublic ? 1 : 0 });
      addToast('success', t('problemDetail.noteSaved'));
    } catch (e: any) {
      addToast('error', e.message || t('common.error'));
    } finally {
      setNoteSaving(false);
    }
  };

  const handleNoteDelete = async () => {
    if (!problem?.id || noteSaving) return;
    if (!window.confirm(t('problemDetail.noteDeleteConfirm'))) return;
    setNoteSaving(true);
    try {
      await api.deleteNote(problem.id);
      setNote(null);
      setNoteContent('');
      setNoteIsPublic(false);
      addToast('success', t('problemDetail.noteDeleted'));
    } catch (e: any) {
      addToast('error', e.message || t('common.error'));
    } finally {
      setNoteSaving(false);
    }
  };

  const formatRelativeTime = (dateStr: string) => {
    const now = new Date();
    const date = new Date(dateStr);
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (minutes < 1) return t('common.justNow');
    if (minutes < 60) return t('common.minutesAgo').replace('{0}', String(minutes));
    if (hours < 24) return t('common.hoursAgo').replace('{0}', String(hours));
    if (days < 30) return t('common.daysAgo').replace('{0}', String(days));
    return date.toLocaleDateString();
  };

  const LANGUAGE_BADGE: Record<string, string> = {
    cpp: 'C++', c: 'C', python: 'Python', java: 'Java', javascript: 'JS', go: 'Go', rust: 'Rust', other: t('solutions.other'),
  };

  const LANGUAGE_OPTIONS = [
    { value: '', label: t('problemDetail.selectLanguage') },
    { value: 'cpp', label: 'C++' },
    { value: 'c', label: 'C' },
    { value: 'python', label: 'Python' },
    { value: 'java', label: 'Java' },
    { value: 'javascript', label: 'JavaScript' },
    { value: 'go', label: 'Go' },
    { value: 'rust', label: 'Rust' },
    { value: 'other', label: t('solutions.other') },
  ];

  const getCategoryLabel = (category: string) => {
    if (category === 'question') return t('discussions.question');
    if (category === 'share') return t('discussions.share');
    return t('discussions.general');
  };

  // ── 初始加载:恢复默认语言(python)的草稿或默认代码(Bug 6 fix) ──
  // 注意:这里只应在问题/草稿键变化时恢复一次,不能依赖 language——
  // 否则每次切换语言都会用该语言的草稿/默认代码覆盖编辑器,违背
  // 「若用户已修改代码则切换语言时不更换代码」的需求。
  const initialLanguageRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftKey) return;
    if (initialLanguageRef.current === draftKey) return;
    initialLanguageRef.current = draftKey;
    const savedDraft = localStorage.getItem(DRAFT_KEY(draftKey, language));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSourceCode(savedDraft || LANGUAGE_TEMPLATES[language] || '');
  }, [draftKey]);

  // ── Auto-save draft to localStorage (Bug 6 fix) ──

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSourceCodeChange = useCallback((value: string) => {
    setSourceCode(value);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      if (draftKey) {
        localStorage.setItem(DRAFT_KEY(draftKey, language), value);
      }
    }, 500);
  }, [draftKey, language]);

  // ── Cleanup on unmount (Bug 2 fix) ──

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollingRef.current) clearTimeout(pollingRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const toggleFavorite = async () => {
    if (!user || !problem?.id || favoriteLoading) return;
    setFavoriteLoading(true);
    try {
      if (isFavorited) {
        await api.removeFavorite(problem.id);
        setIsFavorited(false);
      } else {
        await api.addFavorite(problem.id);
        setIsFavorited(true);
      }
    } catch (e) {
      console.error('Failed to toggle favorite:', e);
    } finally {
      if (isMountedRef.current) setFavoriteLoading(false);
    }
  };

  const openReportModal = () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setReportType('typo');
    setReportDescription('');
    setShowReportModal(true);
  };

  const submitReport = async () => {
    if (!problem?.id) return;
    if (!reportDescription.trim()) {
      addToast('error', t('reports.description'));
      return;
    }
    setReportSubmitting(true);
    try {
      await api.createProblemReport(problem.id, reportType, reportDescription.trim());
      addToast('success', t('reports.reportSubmitted'));
      setShowReportModal(false);
    } catch (e: any) {
      addToast('error', e.message || t('common.error'));
    } finally {
      if (isMountedRef.current) setReportSubmitting(false);
    }
  };

  const handleLanguageChange = async (lang: string) => {
    // 判断用户是否改过当前语言的默认代码:与当前语言的默认(姿势)模板完全一致则视为「未修改」
    const currentDefault = LANGUAGE_TEMPLATES[language] || '';
    const unmodified = sourceCode === currentDefault;

    if (unmodified) {
      // 未修改默认代码:切换语言时更换为对应语言的默认代码(优先用户保存的模板)
      try {
        const data = await api.getTemplate(lang);
        if (data.template?.content) {
          setSourceCode(data.template.content);
        } else {
          setSourceCode(LANGUAGE_TEMPLATES[lang] || '');
        }
      } catch {
        setSourceCode(LANGUAGE_TEMPLATES[lang] || '');
      }
    }
    // 已修改(上面 unmodified 为 false):保留输入框中的代码,仅切换语言
    setLanguage(lang);
  };

  // ── Polling with cleanup (Bug 2 fix) ──

  const pollSubmission = useCallback((id: number) => {
    const maxAttempts = 120;
    let attempts = 0;

    const poll = async () => {
      if (!isMountedRef.current) return;
      try {
        const data = await api.getSubmission(id);
        if (!isMountedRef.current) return;
        const status = data.submission.status;
        setLastStatus(status);

        if (status !== 'pending' && status !== 'running') {
          if (status === 'accepted') {
            setSubmissionStatus('accepted');
          } else {
            setSubmissionStatus((prev) => prev === 'none' ? 'attempted' : prev);
          }
          return;
        }

        attempts++;
        if (attempts < maxAttempts) {
          pollingRef.current = setTimeout(poll, 1500);
        }
      } catch {
        attempts++;
        if (attempts < maxAttempts && isMountedRef.current) {
          pollingRef.current = setTimeout(poll, 2000);
        }
      }
    };

    poll();
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (!problem || submitting) return;
    // Wait for settings to load so we know whether captcha is required
    if (!settingsLoaded) {
      addToast('error', t('common.loading'));
      return;
    }

    if (captchaEnabled && !captchaAnswer.trim()) {
      addToast('error', t('login.captcha'));
      return;
    }

    setSubmitting(true);
    setLastStatus('pending');
    try {
      const result = await api.submitCode({
        problem_id: problem.id,
        language,
        source_code: sourceCode,
        captcha_uuid: captchaEnabled ? captchaUuid : undefined,
        captcha_answer: captchaEnabled ? captchaAnswer.trim() : undefined,
        contest_id: isContestProblem && matchId ? Number(matchId) : undefined,
        team_contest_id: isTeamContestProblem && matchId ? Number(matchId) : undefined,
      });
      setLastSubmissionId(result.submission_id);
      pollSubmission(result.submission_id);
      // Clear draft after successful submission (Bug 6 fix)
      if (draftKey) localStorage.removeItem(DRAFT_KEY(draftKey, language));
      // Reset captcha after successful submission
      if (captchaEnabled) {
        setCaptchaAnswer('');
        captchaRef.current?.refresh();
      }
    } catch (e: any) {
      const msg = e.message || t('common.error');
      // Detect captcha-related errors and give clear feedback
      if (/captcha/i.test(msg)) {
        addToast('error', t('login.captcha') + ': ' + msg);
      } else {
        addToast('error', msg);
      }
      setLastStatus(null);
      // Always refresh captcha on failure — the used uuid is now invalid
      // (backend marks it used regardless of success/failure)
      if (captchaEnabled) {
        setCaptchaAnswer('');
        setCaptchaUuid('');
        captchaRef.current?.refresh();
      }
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }, [user, navigate, problem, submitting, settingsLoaded, addToast, captchaEnabled, captchaAnswer, language, sourceCode, captchaUuid, problemKey, matchId, isContestProblem, isTeamContestProblem, pollSubmission]);

  // ── AI code completion ──

  // Fetch AI status on mount to get allowed models
  useEffect(() => {
    let cancelled = false;
    api.aiStatus().then((data) => {
      if (!cancelled && data.allowed_models && data.allowed_models.length > 0) {
        setAiAllowedModels(data.allowed_models);
        setAiSelectedModel(data.allowed_models[0].model);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const handleAIComplete = async () => {
    if (aiCompleting || !problem) return;
    setAiCompleting(true);
    setAiSuggestion(null);
    try {
      const result = await api.aiComplete({
        code: sourceCode,
        language,
        problem_title: problem.title,
        problem_description: problem.description,
        instruction: aiInstruction || undefined,
        model: aiSelectedModel || undefined,
      });
      if (isMountedRef.current) {
        setAiSuggestion(result.content);
      }
    } catch (e: any) {
      useToastStore.getState().addToast('error', e.message || t('ai.error'));
    } finally {
      if (isMountedRef.current) setAiCompleting(false);
    }
  };

  const applyAISuggestion = () => {
    if (aiSuggestion) {
      handleSourceCodeChange(aiSuggestion);
      setAiSuggestion(null);
      setAiInstruction('');
    }
  };

  // ── Ctrl+Enter shortcut (Bug 7 fix) ──

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit]);

  const getLangExtension = (lang: string) => {
    switch (lang) {
      case 'python': return python();
      case 'cpp': return cpp();
      case 'java': return java();
      case 'javascript': return javascript();
      default: return python();
    }
  };

  const getStatusIcon = () => {
    switch (submissionStatus) {
      case 'accepted':
        return <CheckCircle size={20} className="status-icon accepted" />;
      case 'attempted':
        return <AlertCircle size={20} className="status-icon attempted" />;
      default:
        return <XCircle size={20} className="status-icon none" />;
    }
  };

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loading-spinner"></div>
        <p>{t('problemDetail.loadingProblem')}</p>
      </div>
    );
  }

  if (loadError || !problem) {
    return (
      <div className="empty-container">
        <AlertCircle size={48} style={{ color: 'var(--text-secondary)', opacity: 0.4 }} />
        <h2>{loadError || t('problemDetail.problemNotFound')}</h2>
        {contestAccessDenied && (
          <div style={{ marginTop: 12 }}>
            <p>{contestAccessDenied.reason}</p>
            {user ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" onClick={async () => {
                  try {
                    setLoadError('');
                    // Attempt registration
                    if (contestAccessDenied.contestId) {
                      await api.registerContest(Number(contestAccessDenied.contestId));
                    }
                    // Retry load
                    setLoading(true);
                    window.location.reload();
                  } catch (e: any) {
                    setLoadError(e.message || t('common.error'));
                  }
                }}>{t('contests.register')}</button>
                <Link to={`/match/${contestAccessDenied.contestId}`} className="btn btn-secondary">{t('contests.backToContest')}</Link>
              </div>
            ) : (
              <Link to="/login" className="btn btn-primary">{t('auth.loginToRegister')}</Link>
            )}
          </div>
        )}
        <div style={{ display: 'flex', gap: '8px' }}>
          {loadError && problemKey && (
            <button className="btn btn-secondary" onClick={() => {
              setLoadError('');
              setLoading(true);
              window.location.reload();
            }}>
              {t('common.retry')}
            </button>
          )}
          <Link to="/" className="btn btn-primary">{t('problemDetail.backToProblems')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="problem-detail-page">
      <div className="problem-info">
        <div className="breadcrumb">
          <Link to="/">{t('problemList.title')}</Link>
          <ChevronRight size={14} />
          <span>{problem.title}</span>
        </div>

        <div className="problem-nav">
          {prevProblem ? (
            <Link to={`/problems/${prevProblem.slug}`} className="nav-btn prev">
              <ChevronLeft size={16} /> #{prevProblem.id} {prevProblem.title}
            </Link>
          ) : <span />}
          {nextProblem ? (
            <Link to={`/problems/${nextProblem.slug}`} className="nav-btn next">
              #{nextProblem.id} {nextProblem.title} <ChevronRight size={16} />
            </Link>
          ) : <span />}
        </div>

        <div className="problem-header">
          <div className="problem-title-section">
            <h1 className="problem-title">
              {problem.title}
              {problem.judge_type === 'spj' && (
                <span className="spj-badge" style={{
                  display: 'inline-block',
                  marginLeft: '8px',
                  padding: '2px 8px',
                  fontSize: '12px',
                  fontWeight: '600',
                  borderRadius: '4px',
                  background: 'var(--color-primary, #3b82f6)',
                  color: '#fff',
                  verticalAlign: 'middle',
                }}>
                  {t('admin.spjBadge')}
                </span>
              )}
            </h1>
            <div className="problem-status">
              {getStatusIcon()}
              <span className={`status-text ${submissionStatus}`}>
                {submissionStatus === 'accepted' ? t('problemDetail.solved') : submissionStatus === 'attempted' ? t('problemDetail.attempted') : t('problemDetail.unattempted')}
              </span>
            </div>
          </div>
          <div className="problem-actions">
            {problem.rating && problem.rating >= 800 ? (
              <RatingBadge rating={problem.rating} size="lg" />
            ) : (
              <div
                className="difficulty-badge"
                data-difficulty={problem.difficulty || ''}
              >
                {problem.difficulty}
              </div>
            )}
            <Link
              to={`/solutions?problem_id=${problem.id}&problem_title=${encodeURIComponent(problem.title)}`}
              className="action-btn-outline"
              title={t('solutions.title')}
            >
              <BookOpen size={16} />
            </Link>
            <Link
              to={`/discussions?problem_id=${problem.id}&problem_title=${encodeURIComponent(problem.title)}`}
              className="action-btn-outline"
              title={t('discussions.title')}
            >
              <MessageSquare size={16} />
            </Link>
            {user && (
              <button
                className={`favorite-btn ${isFavorited ? 'active' : ''}`}
                onClick={toggleFavorite}
                disabled={favoriteLoading}
                title={isFavorited ? t('problemDetail.removeFromFavorites') : t('problemDetail.addToFavorites')}
              >
                <Heart size={18} fill={isFavorited ? 'currentColor' : 'none'} />
              </button>
            )}
            {user && (
              <button
                className="action-btn-outline"
                onClick={openReportModal}
                title={t('reports.reportProblem')}
              >
                <Flag size={16} />
              </button>
            )}
          </div>
        </div>

        <div className="problem-meta">
          <span className="meta-item">
            <Clock size={14} /> {t('problemDetail.timeLimit')}: {problem.time_limit}ms
          </span>
          <span className="meta-item">
            <MemoryStick size={14} /> {t('problemDetail.memoryLimit')}: {problem.memory_limit}MB
          </span>
          {stats && (
            <>
              <span className="meta-item">
                <Users size={14} /> {t('problemDetail.submissions')}: {stats.submission_count || 0}
              </span>
              <span className="meta-item">
                <CheckCircle size={14} /> {t('problemDetail.accepted')}: {stats.accepted_count || 0}
              </span>
              <span className={`meta-item pass-rate ${stats.pass_rate != null ? (stats.pass_rate >= 0.6 ? 'high' : stats.pass_rate >= 0.3 ? 'medium' : 'low') : ''}`}>
                {t('problemDetail.passRate')}: {stats.pass_rate != null ? `${Math.round(stats.pass_rate * 100)}%` : 'N/A'}
              </span>
              {stats.submission_count > 0 && (
                <div className="submission-stats-bar">
                  <div className="stat-bar-track">
                    <div
                      className="stat-bar-fill accepted"
                      style={{ width: `${stats.submission_count > 0 ? (stats.accepted_count / stats.submission_count) * 100 : 0}%` }}
                      title={`AC: ${stats.accepted_count}`}
                    />
                  </div>
                  <span className="stat-bar-label">
                    {Math.round(stats.submission_count > 0 ? (stats.accepted_count / stats.submission_count) * 100 : 0)}%
                  </span>
                </div>
              )}
            </>
          )}
          {(() => {
            try {
              return JSON.parse(problem.tags || '[]').map((t: string) => (
                <span key={t} className="tag-chip small">
                  <Tag size={10} /> {t}
                </span>
              ));
            } catch { return null; }
          })()}
        </div>

        <div className="problem-description">
          <h3>{t('problemDetail.description')}</h3>
          <SafeHTML className="markdown-content" markdown text={problem.description} />

          {problem.input_format && (
            <>
              <h3>{t('problemDetail.inputFormat')}</h3>
              <SafeHTML className="markdown-content" markdown text={problem.input_format} />
            </>
          )}

          {problem.output_format && (
            <>
              <h3>{t('problemDetail.outputFormat')}</h3>
              <SafeHTML className="markdown-content" markdown text={problem.output_format} />
            </>
          )}

          {sampleTestcases.map((tc, idx) => (
            <div key={tc.id} className="sample-case">
              <h4>{t('problemDetail.sample')} {idx + 1}</h4>
              <div className="sample-pair">
                <div className="sample-box">
                  <label>{t('problemDetail.input')}</label>
                  <pre>{tc.input}</pre>
                </div>
                <div className="sample-box">
                  <label>{t('problemDetail.output')}</label>
                  <pre>{tc.expected_output}</pre>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tab Navigation ── */}
        <div className="problem-tabs">
          <button
            className={`problem-tab ${activeTab === 'description' ? 'active' : ''}`}
            onClick={() => setActiveTab('description')}
          >
            <BookOpen size={14} />
            {t('problemDetail.tabDescription')}
          </button>
          <button
            className={`problem-tab ${activeTab === 'solutions' ? 'active' : ''}`}
            onClick={() => setActiveTab('solutions')}
          >
            <ThumbsUp size={14} />
            {t('problemDetail.tabSolutions')}
          </button>
          <button
            className={`problem-tab ${activeTab === 'discussions' ? 'active' : ''}`}
            onClick={() => setActiveTab('discussions')}
          >
            <MessageSquare size={14} />
            {t('problemDetail.tabDiscussions')}
          </button>
          {user && (
            <button
              className={`problem-tab ${activeTab === 'notes' ? 'active' : ''}`}
              onClick={() => setActiveTab('notes')}
            >
              <BookOpen size={14} />
              笔记
            </button>
          )}
        </div>

        {/* ── Solutions Tab Content ── */}
        {activeTab === 'solutions' && (
          <div className="tab-content solutions-tab-content">
            <div className="tab-content-toolbar">
              <div className="tab-sort-buttons">
                <button
                  className={`filter-btn ${solutionsSort === 'newest' ? 'active' : ''}`}
                  onClick={() => { setSolutionsSort('newest'); setSolutionsPage(1); }}
                >
                  {t('solutions.newest')}
                </button>
                <button
                  className={`filter-btn ${solutionsSort === 'popular' ? 'active' : ''}`}
                  onClick={() => { setSolutionsSort('popular'); setSolutionsPage(1); }}
                >
                  {t('solutions.popular')}
                </button>
              </div>
              {user && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowSolutionForm(!showSolutionForm)}
                >
                  <Plus size={14} />
                  {t('problemDetail.writeSolution')}
                </button>
              )}
            </div>

            {showSolutionForm && (
              <div className="inline-form-card">
                <div className="inline-form-header">
                  <BookOpen size={18} />
                  <h3>{t('problemDetail.writeSolution')}</h3>
                  <button className="inline-form-close" onClick={() => setShowSolutionForm(false)}>
                    <X size={16} />
                  </button>
                </div>
                <form onSubmit={handleSolutionSubmit} className="inline-form">
                  <div className="form-group">
                    <label>{t('problemDetail.solutionTitle')}</label>
                    <input
                      type="text"
                      className="form-input"
                      value={solutionFormTitle}
                      onChange={(e) => setSolutionFormTitle(e.target.value)}
                      placeholder={t('problemDetail.solutionTitlePlaceholder')}
                      required
                      maxLength={200}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('problemDetail.solutionLanguage')}</label>
                    <select
                      className="form-select"
                      value={solutionFormLanguage}
                      onChange={(e) => setSolutionFormLanguage(e.target.value)}
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>{t('problemDetail.solutionContent')}</label>
                    <textarea
                      className="form-textarea"
                      value={solutionFormContent}
                      onChange={(e) => setSolutionFormContent(e.target.value)}
                      placeholder={t('problemDetail.solutionContentPlaceholder')}
                      required
                      rows={8}
                    />
                    <div style={{marginTop:'4px'}}>
                      <ImageUploadButton onInsert={(md) => setSolutionFormContent(prev => prev + (prev ? '\n' : '') + md)} />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowSolutionForm(false)}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={solutionSubmitting || !solutionFormTitle.trim() || !solutionFormContent.trim()}
                    >
                      {solutionSubmitting ? t('problemDetail.submittingSolution') : t('problemDetail.submitSolution')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {solutionsLoading ? (
              <div className="tab-loading">
                <div className="loading-spinner" />
                <span>{t('common.loading')}</span>
              </div>
            ) : solutions.length === 0 ? (
              <div className="tab-empty">
                <MessageSquare size={36} />
                <p>{t('solutions.noSolutions')}</p>
                {user && (
                  <button className="btn btn-primary btn-sm" onClick={() => setShowSolutionForm(true)}>
                    <Plus size={14} />
                    {t('problemDetail.writeSolution')}
                  </button>
                )}
              </div>
            ) : (
              <div className="inline-list">
                {solutions.map((solution) => (
                  <Link
                    key={solution.id}
                    to={`/solutions/${solution.id}`}
                    className="inline-card solution-inline-card"
                  >
                    <div className="inline-card-main">
                      <div className="inline-card-header">
                        <h4 className="inline-card-title">{solution.title}</h4>
                        {solution.language && (
                          <span className="language-badge">
                            {LANGUAGE_BADGE[solution.language] || solution.language}
                          </span>
                        )}
                      </div>
                      <div className="inline-card-meta">
                        <span className="inline-card-author">{solution.username || solution.author}</span>
                        <span className="inline-card-dot">·</span>
                        <span className="inline-card-date">
                          <Clock size={12} />
                          {formatRelativeTime(solution.created_at)}
                        </span>
                      </div>
                    </div>
                    <div className="inline-card-stats">
                      <span className="inline-stat" title={t('solutions.likes')}>
                        <ThumbsUp size={14} />
                        {solution.vote_count || 0}
                      </span>
                      <span className="inline-stat" title={t('solutions.views')}>
                        <Eye size={14} />
                        {solution.view_count || 0}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {solutionsPagination.totalPages > 1 && (
              <div className="tab-pagination">
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={solutionsPage <= 1}
                  onClick={() => setSolutionsPage(solutionsPage - 1)}
                >
                  {t('common.previous')}
                </button>
                <span className="page-info">
                  {t('common.page').replace('{0}', String(solutionsPage)).replace('{1}', String(solutionsPagination.totalPages))}
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={solutionsPage >= solutionsPagination.totalPages}
                  onClick={() => setSolutionsPage(solutionsPage + 1)}
                >
                  {t('common.next')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Discussions Tab Content ── */}
        {activeTab === 'discussions' && (
          <div className="tab-content discussions-tab-content">
            <div className="tab-content-toolbar">
              <div className="tab-filter-group">
                <Tag size={14} />
                {['all', 'question', 'share', 'general'].map((cat) => (
                  <button
                    key={cat}
                    className={`filter-btn ${discussionsCategory === cat ? 'active' : ''}`}
                    onClick={() => { setDiscussionsCategory(cat); setDiscussionsPage(1); }}
                  >
                    {cat === 'all' ? t('discussions.all') : getCategoryLabel(cat)}
                  </button>
                ))}
                <span className="filter-separator">|</span>
                <button
                  className={`filter-btn ${discussionsSort === 'newest' ? 'active' : ''}`}
                  onClick={() => { setDiscussionsSort('newest'); setDiscussionsPage(1); }}
                >
                  {t('discussions.newest')}
                </button>
                <button
                  className={`filter-btn ${discussionsSort === 'active' ? 'active' : ''}`}
                  onClick={() => { setDiscussionsSort('active'); setDiscussionsPage(1); }}
                >
                  {t('discussions.active')}
                </button>
              </div>
              {user && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setShowDiscussionForm(!showDiscussionForm)}
                >
                  <Plus size={14} />
                  {t('problemDetail.newDiscussion')}
                </button>
              )}
            </div>

            {showDiscussionForm && (
              <div className="inline-form-card">
                <div className="inline-form-header">
                  <MessageSquare size={18} />
                  <h3>{t('problemDetail.newDiscussion')}</h3>
                  <button className="inline-form-close" onClick={() => setShowDiscussionForm(false)}>
                    <X size={16} />
                  </button>
                </div>
                <form onSubmit={handleDiscussionSubmit} className="inline-form">
                  <div className="form-group">
                    <label>{t('problemDetail.discussionTitle')}</label>
                    <input
                      type="text"
                      className="form-input"
                      value={discussionFormTitle}
                      onChange={(e) => setDiscussionFormTitle(e.target.value)}
                      placeholder={t('problemDetail.discussionTitlePlaceholder')}
                      required
                      maxLength={200}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('problemDetail.discussionCategory')}</label>
                    <select
                      className="form-select"
                      value={discussionFormCategory}
                      onChange={(e) => setDiscussionFormCategory(e.target.value)}
                    >
                      <option value="question">{getCategoryLabel('question')}</option>
                      <option value="share">{getCategoryLabel('share')}</option>
                      <option value="general">{getCategoryLabel('general')}</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>{t('problemDetail.discussionContent')}</label>
                    <textarea
                      className="form-textarea"
                      value={discussionFormContent}
                      onChange={(e) => setDiscussionFormContent(e.target.value)}
                      placeholder={t('problemDetail.discussionContentPlaceholder')}
                      required
                      rows={8}
                    />
                    <div style={{marginTop:'4px'}}>
                      <ImageUploadButton onInsert={(md) => setDiscussionFormContent(prev => prev + (prev ? '\n' : '') + md)} />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setShowDiscussionForm(false)}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={discussionSubmitting || !discussionFormTitle.trim() || !discussionFormContent.trim()}
                    >
                      {discussionSubmitting ? t('problemDetail.submittingDiscussion') : t('problemDetail.submitDiscussion')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {discussionsLoading ? (
              <div className="tab-loading">
                <div className="loading-spinner" />
                <span>{t('common.loading')}</span>
              </div>
            ) : discussions.length === 0 ? (
              <div className="tab-empty">
                <MessageSquare size={36} />
                <p>{t('discussions.noDiscussions')}</p>
                {user && (
                  <button className="btn btn-primary btn-sm" onClick={() => setShowDiscussionForm(true)}>
                    <Plus size={14} />
                    {t('problemDetail.newDiscussion')}
                  </button>
                )}
              </div>
            ) : (
              <div className="inline-list">
                {discussions.map((discussion) => (
                  <Link
                    key={discussion.id}
                    to={`/discussions/${discussion.id}`}
                    className={`inline-card discussion-inline-card${discussion.is_pinned ? ' pinned' : ''}`}
                  >
                    <div className="inline-card-stats-col">
                      <span className="inline-stat" title={t('discussions.replies')}>
                        <MessageSquare size={14} />
                        {discussion.reply_count ?? 0}
                      </span>
                      <span className="inline-stat" title={t('discussions.views')}>
                        <Eye size={14} />
                        {discussion.view_count ?? 0}
                      </span>
                    </div>
                    <div className="inline-card-main">
                      <div className="inline-card-header">
                        <h4 className="inline-card-title">{discussion.title}</h4>
                        <span className={`category-badge ${discussion.category || 'general'}`}>
                          {getCategoryLabel(discussion.category)}
                        </span>
                      </div>
                      <div className="inline-card-meta">
                        <span className="inline-card-author">{discussion.username || discussion.user_id}</span>
                        <span className="inline-card-dot">·</span>
                        <span className="inline-card-date">
                          <Clock size={12} />
                          {formatRelativeTime(discussion.created_at)}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {discussionsPagination && discussionsPagination.total_pages > 1 && (
              <div className="tab-pagination">
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={discussionsPage <= 1}
                  onClick={() => setDiscussionsPage(discussionsPage - 1)}
                >
                  {t('common.previous')}
                </button>
                <span className="page-info">
                  {t('common.page').replace('{0}', String(discussionsPage)).replace('{1}', String(discussionsPagination.total_pages))}
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={discussionsPage >= discussionsPagination.total_pages}
                  onClick={() => setDiscussionsPage(discussionsPage + 1)}
                >
                  {t('common.next')}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Notes Tab Content ── */}
        {activeTab === 'notes' && (
          <div className="tab-content notes-tab-content">
            <div className="tab-content-toolbar">
              <div className="tab-filter-group">
                <label className="checkbox-label note-public-toggle">
                  <input
                    type="checkbox"
                    checked={noteIsPublic}
                    onChange={(e) => setNoteIsPublic(e.target.checked)}
                  />
                  {t('problemDetail.notePublic')}
                </label>
              </div>
            </div>

            {noteLoading ? (
              <div className="tab-loading">
                <div className="loading-spinner" />
                <span>{t('common.loading')}</span>
              </div>
            ) : (
              <>
                <div className="form-group">
                  <textarea
                    className="form-textarea"
                    rows={10}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder={t('problemDetail.notePlaceholder')}
                    maxLength={50000}
                  />
                  <div style={{marginTop:'4px'}}>
                    <ImageUploadButton onInsert={(md) => setNoteContent(prev => prev + (prev ? '\n' : '') + md)} />
                  </div>
                </div>
                <div className="form-actions">
                  {note && (
                    <button className="btn btn-danger btn-sm" onClick={handleNoteDelete} disabled={noteSaving}>
                      <Trash2 size={14} /> {t('common.delete')}
                    </button>
                  )}
                  <button className="btn btn-primary btn-sm" onClick={handleNoteSave} disabled={noteSaving}>
                    <Save size={14} />
                    {noteSaving ? t('problemDetail.savingNote') : t('problemDetail.saveNote')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {activeTab === 'description' && (
        <div className="code-panel">
        <div className="code-header">
          <select
            className="language-select"
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value)}
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.value} value={lang.value}>{lang.label}</option>
            ))}
          </select>

          <div style={{display:'flex',gap:'8px',alignItems:'center'}}>
            {aiAllowedModels.length > 0 && (
              <select
                className="language-select"
                value={aiSelectedModel}
                onChange={(e) => setAiSelectedModel(e.target.value)}
                title={t('ai.selectModel')}
                style={{fontSize:'12px',maxWidth:'160px'}}
              >
                {aiAllowedModels.map((m) => (
                  <option key={m.model} value={m.model}>{m.display_name}</option>
                ))}
              </select>
            )}
            <button
              className="btn btn-secondary btn-sm"
              onClick={handleAIComplete}
              disabled={aiCompleting}
              title={t('ai.completeCode')}
            >
              <Sparkles size={14} />
              {aiCompleting ? t('ai.completing') : t('ai.completeCode')}
            </button>

            <button
              className={`btn btn-primary ${submitting ? 'btn-loading' : ''}`}
              onClick={handleSubmit}
              disabled={submitting || !settingsLoaded}
              title="Ctrl+Enter"
            >
              <Send size={14} />
              {submitting ? t('problemDetail.submitting') : t('problemDetail.submit')}
            </button>
          </div>
        </div>

        {aiCompleting && (
          <div style={{padding:'8px 12px',display:'flex',alignItems:'center',gap:'8px',color:'var(--text-secondary)',fontSize:'14px'}}>
            <div className="loading-spinner" style={{width:'16px',height:'16px',borderWidth:'2px'}} />
            {t('ai.thinking')}
          </div>
        )}

        {aiSuggestion !== null && (
          <div style={{padding:'12px',borderBottom:'1px solid var(--border-color)',background:'var(--bg-hover)'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px'}}>
              <span style={{fontWeight:'600',fontSize:'14px',display:'flex',alignItems:'center',gap:'6px'}}>
                <Sparkles size={14} />
                {t('ai.aiSuggestion')}
              </span>
              <div style={{display:'flex',gap:'8px'}}>
                <button className="btn btn-secondary btn-sm" onClick={() => setAiSuggestion(null)}>
                  {t('ai.dismiss')}
                </button>
                <button className="btn btn-primary btn-sm" onClick={applyAISuggestion}>
                  {t('ai.applyCode')}
                </button>
              </div>
            </div>
            <pre style={{margin:0,maxHeight:'300px',overflow:'auto',fontSize:'13px',lineHeight:'1.5',background:'var(--bg-code)',padding:'12px',borderRadius:'8px'}}>
              {aiSuggestion}
            </pre>
          </div>
        )}

        <div className="editor-wrapper">
          <ClientOnly>
            <CodeMirror
              value={sourceCode}
              height="400px"
              theme={theme === 'dark' ? oneDark : undefined}
              extensions={[getLangExtension(language)]}
              onChange={handleSourceCodeChange}
              style={{ fontSize: `${settings.editor_font_size || 14}px` }}
            />
          </ClientOnly>
        </div>

        {captchaEnabled && (
          <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-hover)' }}>
            <Captcha
              ref={captchaRef}
              onCaptchaReady={(data) => setCaptchaUuid(data.uuid)}
              onCaptchaChange={setCaptchaAnswer}
              captchaAnswer={captchaAnswer}
            />
          </div>
        )}

        {lastStatus && (
          <div className="submit-result">
            {lastSubmissionId && (
              <Link to={`/submissions/${lastSubmissionId}`} className="result-link">
                {t('problemDetail.viewSubmission')} #{lastSubmissionId}
              </Link>
            )}
            <StatusBadge status={lastStatus} />
          </div>
        )}

        {user && recentSubmissions.length > 0 && (
          <div className="recent-submissions">
            <h3>{t('problemDetail.recentSubmissions')}</h3>
            <div className="recent-submissions-list">
              {recentSubmissions.map((sub: any) => (
                <Link key={sub.id} to={`/submissions/${sub.id}`} className="recent-submission-item">
                  <StatusBadge status={sub.status} />
                  <span className="submission-lang">{sub.language}</span>
                  <span className="submission-time">{new Date(sub.created_at).toLocaleString()}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        </div>
      )}

      {showReportModal && (
        <div className="modal-overlay" onClick={() => !reportSubmitting && setShowReportModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t('reports.reportProblem')}</h2>
              <button className="modal-close" onClick={() => setShowReportModal(false)} disabled={reportSubmitting}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>{t('reports.reportType')}</label>
                <select
                  className="form-input"
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  disabled={reportSubmitting}
                >
                  <option value="typo">{t('reports.typo')}</option>
                  <option value="wrong_answer">{t('reports.wrong_answer')}</option>
                  <option value="ambiguous">{t('reports.ambiguous')}</option>
                  <option value="missing_data">{t('reports.missing_data')}</option>
                  <option value="other">{t('reports.other')}</option>
                </select>
              </div>
              <div className="form-group">
                <label>{t('reports.description')}</label>
                <textarea
                  className="form-textarea"
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder={t('reports.descriptionPlaceholder')}
                  rows={5}
                  disabled={reportSubmitting}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowReportModal(false)} disabled={reportSubmitting}>
                {t('reports.cancel')}
              </button>
              <button className="btn btn-primary" onClick={submitReport} disabled={reportSubmitting}>
                {reportSubmitting ? t('common.loading') : t('reports.submit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 页底通栏区块:题目趋势 / 相关题目 / 提交语言分布 */}
      <div className="problem-bottom-sections">
        {trend.length > 0 && (
          <div className="problem-trend-section">
            <h3>{t('problemDetail.trend')}</h3>
            <div className="problem-trend-chart">
              {(() => {
                const max = Math.max(1, ...trend.map((d) => d.total));
                return trend.map((d) => (
                  <div key={d.day} className="trend-col" title={`${d.day}: ${d.accepted} AC / ${d.total} 提交`}>
                    <div className="trend-bars">
                      <div className="trend-ac" style={{ height: `${(d.accepted / max) * 100}%` }} />
                      <div className="trend-total" style={{ height: `${(d.total / max) * 100}%` }} />
                    </div>
                    <span className="trend-label">{d.day.slice(3)}</span>
                  </div>
                ));
              })()}
            </div>
          </div>
        )}

        {relatedProblems.length > 0 && (
          <div className="related-problems-section">
            <h3>关联题目</h3>
            <div className="related-problems-list">
              {relatedProblems.map((p: any) => (
                <Link key={p.id} to={`/problems/${p.slug}`} className="related-problem-item">
                  <span className="related-problem-title">{p.title}</span>
                  <span className="related-problem-difficulty">{p.difficulty}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {problemLanguages.length > 0 && (
          <div className="problem-languages-section">
            <h3>提交语言分布</h3>
            <div className="language-bars" style={{display:'flex',flexDirection:'column',gap:8,margin:'12px 0'}}>
              {(() => {
                const total = problemLanguages.reduce((s: number, l: any) => s + l.count, 0);
                return problemLanguages.map((lang: any) => (
                  <div key={lang.language} className="language-bar-item" style={{display:'flex',alignItems:'center',gap:8}}>
                    <span style={{width:80,fontSize:13,color:'var(--text-secondary)'}}>{lang.language}</span>
                    <div style={{flex:1,height:16,background:'var(--bg-tertiary)',borderRadius:8,overflow:'hidden'}}>
                      <div style={{width:`${(lang.count / total) * 100}%`,height:'100%',background:'var(--accent)',borderRadius:8,transition:'width 0.3s'}} />
                    </div>
                    <span style={{width:40,fontSize:12,color:'var(--text-muted)',textAlign:'right'}}>{lang.count}</span>
                  </div>
                ));
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
