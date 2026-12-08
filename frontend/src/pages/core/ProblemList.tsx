import { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/auth';
import { Search, Tag, Clock, MemoryStick, Filter, CheckCircle, AlertCircle, Dices } from 'lucide-react';
import { DIFFICULTY_COLORS, DIFFICULTIES } from '../../constants';
import RatingBadge from '../../components/RatingBadge';
import { SkeletonTable } from '../../components/Skeleton';
import { t } from '../../i18n';
import { useToastStore } from '../../store/toast';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { highlightText } from '../../utils/highlight';
import { useSSRPage } from '../../ssr/useSSRPage';
import './ProblemList.css';

// SSR 注入数据(对应 backend/src/loaders.ts 中 problemList loader 的返回)
interface ProblemListSSRData {
  problems?: { problems?: any[]; pagination?: any };
  tags?: { tags?: string[] };
  userSolved?: { problems?: { id: number }[] };
}

export default function ProblemList() {
  const { user } = useAuthStore();
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ssr = useSSRPage<ProblemListSSRData>('problemList');
  const firstRunRef = useRef<boolean>(true);
  const [problems, setProblems] = useState<any[]>(ssr?.problems?.problems ?? []);
  const [pagination, setPagination] = useState<any>(ssr?.problems?.pagination ?? {});
  const initialSearch = searchParams.get('search') || '';
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const [selectedTag, setSelectedTag] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');
  const [passRateFilter, setPassRateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!ssr);
  const [error, setError] = useState('');
  const [allTags, setAllTags] = useState<string[]>(ssr?.tags?.tags ?? []);
  const [tagTree, setTagTree] = useState<any[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<number | 0>(0);
  const [solvedProblems, setSolvedProblems] = useState<Set<number>>(
    () => new Set((ssr?.userSolved?.problems ?? []).map((p) => p.id))
  );
  const [attemptedProblems, setAttemptedProblems] = useState<Set<number>>(new Set());
  useDocumentTitle(t('problemList.title'));

  const fetchTags = useCallback(async () => {
    try {
      const data = await api.getProblemTags();
      setAllTags(data.tags);
    } catch {
      // fallback: extract from current page results
    }
    try {
      const tree = await api.getTagsTree();
      setTagTree(tree.categories || []);
    } catch {
      // 标签树不可用时静默忽略(不影响题库列表)
    }
  }, []);

  const fetchProblems = useCallback(async () => {
    try {
      const data = await api.getProblems({
        page,
        pageSize: 20,
        search: debouncedSearch || undefined,
        tag: selectedTag || undefined,
        tagId: selectedTagId || undefined,
        difficulty: selectedDifficulty || undefined,
      });
      setProblems(data.problems);
      setPagination(data.pagination);
      setError('');
    } catch (e: any) {
      addToast('error', t('common.loadError'));
      console.error('Failed to fetch problems:', e);
      setError(e.message || t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, selectedTag, selectedTagId, selectedDifficulty, addToast]);

  const fetchUserProgress = useCallback(async () => {
    try {
      const solved = await api.getUserSolved();
      const solvedIds = new Set(solved.problems.map((p: any) => p.id));
      setSolvedProblems(solvedIds);

      const submissions = await api.getSubmissions({ pageSize: 100 });
      const attemptedIds = new Set(
        submissions.submissions
          .filter((s: any) => !solvedIds.has(s.problem_id))
          .map((s: any) => s.problem_id)
      );
      setAttemptedProblems(attemptedIds);
    } catch (e) {
      addToast('error', t('common.error'));
      console.error('Failed to fetch user progress:', e);
    }
  }, [addToast]);

  useEffect(() => {
    // SSR 已注入数据则跳过首次拉取(避免重复请求与首屏闪烁)
    if (ssr && firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    firstRunRef.current = false;
    /* eslint-disable react-hooks/set-state-in-effect -- standard mount-time fetch pattern; setState runs after async resolves */
    fetchProblems();
    if (user) {
      fetchUserProgress();
    }
    fetchTags();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [user, fetchProblems, fetchUserProgress, fetchTags, ssr]);

  const getProblemStatus = (problemId: number) => {
    if (solvedProblems.has(problemId)) return 'accepted';
    if (attemptedProblems.has(problemId)) return 'attempted';
    return 'none';
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setDebouncedSearch(search);
    setPage(1);
  };

  // Debounce search input
  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setDebouncedSearch(search);
    }, 400);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [search]);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setSelectedTag('');
    setSelectedTagId(0);
    setSelectedDifficulty('');
    setPassRateFilter('');
    setStatusFilter('');
    setPage(1);
  };

  // 随机一题:按当前筛选条件(difficulty/tag/tagId)随机跳转
  const handleRandomProblem = async () => {
    try {
      const { problem } = await api.getRandomProblem({
        difficulty: selectedDifficulty || undefined,
        tag: selectedTag || undefined,
        tagId: selectedTagId || undefined,
      });
      navigate(`/problems/${problem.slug}`);
    } catch (e: any) {
      addToast('error', e.message || t('common.error'));
    }
  };

  return (
    <div className="problem-list-page">
      <div className="page-header">
        <h1>{t('problemList.title')}</h1>
        <div className="page-header-actions">
          <button className="btn btn-secondary btn-sm random-problem-btn" onClick={handleRandomProblem} title={t('problemList.randomProblem')}>
            <Dices size={14} /> {t('problemList.randomProblem')}
          </button>
          <form className="search-bar" onSubmit={handleSearch}>
            <Search size={16} />
            <input
              type="text"
              placeholder={t('problemList.searchPlaceholder')}
              name="problem_search"
              autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </form>
        </div>
      </div>

      <div className="filters">
        <div className="difficulty-filter">
          <Filter size={14} />
          <span className="filter-label">{t('problemList.difficulty')}:</span>
          <select
            className="filter-select"
            value={selectedDifficulty}
            onChange={(e) => { setSelectedDifficulty(e.target.value); setPage(1); }}
          >
            <option value="">{t('problemList.allDifficulty')}</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d} style={{ color: DIFFICULTY_COLORS[d] || undefined }}>{d}</option>
            ))}
          </select>
        </div>

        {allTags.length > 0 && (
          <div className="tag-filter">
            <Tag size={14} />
            {selectedTag ? (
              <button className="tag-chip active" onClick={() => { setSelectedTag(''); setPage(1); }}>
                {selectedTag} ×
              </button>
            ) : (
              allTags.map((tag) => (
                <button key={tag} className="tag-chip" onClick={() => { setSelectedTag(tag); setPage(1); }}>
                  {tag}
                </button>
              ))
            )}
          </div>
        )}

        {tagTree.length > 0 && (
          <div className="tag-tree-filter">
            <Tag size={14} />
            <span className="filter-label">{t('problemList.categoryTags')}:</span>
            {tagTree.map((cat) => (
              <span key={cat.id} className="tag-tree-group">
                <span className="tag-tree-category">{cat.name}:</span>
                {cat.tags?.map((tag: any) => (
                  <button
                    key={tag.id}
                    className={`tag-chip${selectedTagId === tag.id ? ' active' : ''}`}
                    onClick={() => { setSelectedTagId(selectedTagId === tag.id ? 0 : tag.id); setPage(1); }}
                    title={tag.problem_count ? `${tag.name} (${tag.problem_count})` : tag.name}
                  >
                    {tag.name}
                  </button>
                ))}
              </span>
            ))}
          </div>
        )}

        {user && (
          <div className="status-filter">
            <Filter size={14} />
            <span className="filter-label">状态:</span>
            <select className="filter-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">全部</option>
              <option value="accepted">已通过</option>
              <option value="attempted">已尝试</option>
            </select>
          </div>
        )}

        <div className="passrate-filter">
          <Filter size={14} />
          <span className="filter-label">通过率:</span>
          <select className="filter-select" value={passRateFilter} onChange={(e) => { setPassRateFilter(e.target.value); setPage(1); }}>
            <option value="">全部</option>
            <option value="high">高 (&gt;60%)</option>
            <option value="medium">中 (30-60%)</option>
            <option value="low">低 (&lt;30%)</option>
          </select>
        </div>
      </div>

      {(selectedTag || selectedDifficulty || debouncedSearch || passRateFilter || statusFilter) && (
        <button className="clear-filters-btn" onClick={clearFilters}>
          {t('problemList.clearFilters')}
        </button>
      )}

      {error && (
        <div className="error-banner">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => { setLoading(true); setError(''); fetchProblems(); }}>{t('common.retry')}</button>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={10} />
      ) : error ? null : problems.length === 0 ? (
        <div className="empty">{t('problemList.noProblemsFound')}</div>
      ) : (
        <div className="problem-table">
          <div className="problem-table-header">
            <span className="col-status">{t('problemList.status')}</span>
            <span className="col-id">#</span>
            <span className="col-title">{t('problemList.titleCol')}</span>
            <span className="col-difficulty">{t('problemList.difficulty')}</span>
            <span className="col-tags">{t('problemList.tags')}</span>
            <span className="col-submissions">{t('problemList.submissions')}</span>
            <span className="col-rate">{t('problemList.passRate')}</span>
            <span className="col-limit">{t('problemList.limits')}</span>
          </div>
          {problems.map((problem, index) => {
            const status = getProblemStatus(problem.id);
            const displayId = (pagination.page - 1) * pagination.pageSize + index + 1;
            const rateLevel = problem.pass_rate != null
              ? (problem.pass_rate >= 0.6 ? 'high' : problem.pass_rate >= 0.3 ? 'medium' : 'low')
              : '';
            const ratePct = problem.pass_rate != null ? Math.round(problem.pass_rate * 100) : null;
            return (
              <Link
                key={problem.id}
                to={`/problems/${problem.slug}`}
                className={`problem-row ${status}`}
                data-difficulty={problem.difficulty || ''}
              >
                <span className="col-status">
                  {status === 'accepted' && <CheckCircle size={16} className="status-icon accepted" />}
                  {status === 'attempted' && <AlertCircle size={16} className="status-icon attempted" />}
                </span>
                <span className="col-id">{displayId}</span>
                <span className="col-title">{highlightText(problem.title, debouncedSearch)}</span>
                <span className="col-difficulty">
                  {problem.rating && problem.rating >= 800 ? (
                    <RatingBadge rating={problem.rating} size="sm" />
                  ) : (
                    <span style={{ color: DIFFICULTY_COLORS[problem.difficulty] || 'var(--text-secondary)' }}>
                      {problem.difficulty}
                    </span>
                  )}
                </span>
                <span className="col-tags">
                  {(() => {
                    try {
                      return JSON.parse(problem.tags || '[]').map((t: string) => (
                        <span key={t} className="tag-chip small">{t}</span>
                      ));
                    } catch {
                      return null;
                    }
                  })()}
                </span>
                <span className="col-submissions">{problem.submission_count || 0}</span>
                <span className="col-rate">
                  {ratePct !== null ? (
                    <>
                      <span className="pass-rate-bar">
                        <span
                          className={`pass-rate-fill ${rateLevel}`}
                          style={{ width: `${ratePct}%` }}
                        />
                      </span>
                      <span className={`pass-rate-text ${rateLevel}`}>{ratePct}%</span>
                    </>
                  ) : (
                    <span className="pass-rate-text">-</span>
                  )}
                </span>
                <span className="col-limit">
                  <span className="limit-item">
                    <Clock size={12} /> {problem.time_limit}ms
                  </span>
                  <span className="limit-item">
                    <MemoryStick size={12} /> {problem.memory_limit}MB
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="pagination">
          <button
            className="btn btn-secondary btn-sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            {t('common.previous')}
          </button>
          <span className="page-info">
            {t('common.page').replace('{0}', String(page)).replace('{1}', String(pagination.totalPages))}
          </span>
          <button
            className="btn btn-secondary btn-sm"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage(page + 1)}
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </div>
  );
}
