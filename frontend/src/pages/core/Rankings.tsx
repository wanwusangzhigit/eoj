import { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { Trophy, Medal, Award, Crown, Target, TrendingUp, AlertCircle, Star, Search } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import RatingBadge from '../../components/RatingBadge';
import { getRatingColor } from '../../utils/rating';
import { t } from '../../i18n';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useSSRPage } from '../../ssr/useSSRPage';
import './Rankings.css';

type Mode = 'solved' | 'rating';

// SSR 注入数据(对应 backend/src/loaders.ts 中 rankings loader 的返回)
interface RankingsSSRData {
  rankings?: any[];
}

export default function Rankings() {
  const ssr = useSSRPage<RankingsSSRData>('rankings');
  const firstRunRef = useRef<boolean>(true);
  const [rankings, setRankings] = useState<any[]>(ssr?.rankings ?? []);
  const [loading, setLoading] = useState(!ssr);
  const [loadError, setLoadError] = useState(false);
  const [timeRange, setTimeRange] = useState<'all' | 'week' | 'month'>('all');
  const [mode, setMode] = useState<Mode>('solved');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<any>(null);
  useDocumentTitle(t('rankings.title'));

  const filteredRankings = rankings.filter(u => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (u.username?.toLowerCase().includes(q));
  });

  const fetchRankings = useCallback(async () => {
    try {
      setLoadError(false);
      if (mode === 'rating') {
        const data = await api.getRatingLeaderboard({ page, pageSize: 50 });
        setRankings(data.rankings);
        setPagination(data.pagination || null);
      } else {
        const data = await api.getRankings(50, timeRange);
        setRankings(data.rankings);
        setPagination(null);
      }
    } catch (e) {
      console.error('Failed to fetch rankings:', e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [mode, timeRange, page]);

  useEffect(() => {
    // SSR 已注入数据则跳过首次拉取(避免重复请求与首屏闪烁)
    if (ssr && firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    firstRunRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRankings();
  }, [fetchRankings, ssr]);

  // Reset to the first page when switching mode or time range.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional state sync on filter change
    setPage(1);
  }, [mode, timeRange]);

  const getRankIcon = (rank: number) => {
    if (rank === 1) return <Crown className="rank-icon gold" size={28} />;
    if (rank === 2) return <Medal className="rank-icon silver" size={24} />;
    if (rank === 3) return <Award className="rank-icon bronze" size={24} />;
    return <span className="rank-number">{rank}</span>;
  };

  const getRankClass = (rank: number) => {
    if (rank === 1) return 'rank-gold';
    if (rank === 2) return 'rank-silver';
    if (rank === 3) return 'rank-bronze';
    return '';
  };

  const showPagination = pagination && pagination.totalPages > 1;

  if (loading) {
    return <LoadingSpinner message={t('rankings.loadingRankings')} />;
  }

  return (
    <div className="rankings-page">
      {loadError && (
        <div className="error-banner">
          <AlertCircle size={16} />
          <span>{t('rankings.loadError')}</span>
          <button className="btn btn-secondary btn-sm" onClick={fetchRankings}>{t('common.retry')}</button>
        </div>
      )}
      <div className="rankings-header">
        <div className="rankings-title-section">
          <Trophy size={32} className="title-icon" />
          <div>
            <h1 className="page-title">{t('rankings.title')}</h1>
            <p className="page-subtitle">{t('rankings.subtitle')}</p>
          </div>
        </div>

        <div className="rankings-controls">
          <div className="mode-switcher">
            <button
              className={`mode-btn ${mode === 'solved' ? 'active' : ''}`}
              onClick={() => setMode('solved')}
              title={t('rankings.bySolved')}
            >
              <Target size={14} />
              {t('rankings.bySolved')}
            </button>
            <button
              className={`mode-btn ${mode === 'rating' ? 'active' : ''}`}
              onClick={() => setMode('rating')}
              title={t('rankings.byRating')}
            >
              <Star size={14} />
              {t('rankings.byRating')}
            </button>
          </div>

          {mode === 'solved' && (
            <div className="time-filter">
              {(['all', 'week', 'month'] as const).map((range) => (
                <button
                  key={range}
                  className={`time-filter-btn ${timeRange === range ? 'active' : ''}`}
                  onClick={() => setTimeRange(range)}
                >
                  {range === 'all' && <TrendingUp size={14} />}
                  {range === 'all' && t('rankings.allTime')}
                  {range === 'week' && t('rankings.weekly')}
                  {range === 'month' && t('rankings.monthly')}
                </button>
              ))}
            </div>
          )}

          <div className="rankings-search">
            <Search size={14} />
            <input
              type="text"
              className="rankings-search-input"
              placeholder="搜索用户名..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {filteredRankings.length === 0 ? (
        <div className="empty-state">
          <Target size={48} className="empty-icon" />
          <h3>{mode === 'rating' ? t('rankings.noRatingsYet') : t('rankings.noSubmissionsYet')}</h3>
          <p>{t('rankings.beTheFirst')}</p>
        </div>
      ) : (
        <div className="rankings-table">
          <div className="rankings-table-header">
            <span className="header-rank">{t('rankings.rank')}</span>
            <span className="header-user">{t('rankings.user')}</span>
            {mode === 'solved' && <span className="header-score">{t('rankings.solved')}</span>}
            {mode === 'rating' && <span className="header-rating">{t('rankings.rating')}</span>}
          </div>
          {filteredRankings.map((user) => {
            const rank = mode === 'rating' ? user.rank : user.rank;
            return (
              <Link
                key={`${user.user_id ?? user.id}-${mode}`}
                to={`/users/${user.user_id ?? user.id}`}
                className={`rankings-row ${mode === 'rating' ? 'rating-mode' : ''} ${getRankClass(rank)}`}
              >
                <div className="rank-cell">{getRankIcon(rank)}</div>
                <div className="user-cell">
                  {user.avatar_url && (
                    <img src={user.avatar_url} alt={user.username} className="user-avatar" />
                  )}
                  <div className="user-info">
                    <span className="username">{user.username}</span>
                    {rank <= 3 && (
                      <span className={`rank-badge ${getRankClass(rank)}`}>
                        {rank === 1 ? t('rankings.champion') : rank === 2 ? t('rankings.runnerUp') : t('rankings.thirdPlace')}
                      </span>
                    )}
                  </div>
                </div>
                {mode === 'solved' && (
                  <div className="score-cell">
                    <span className="score">{user.solved_count}</span>
                    <span className="score-label">{t('rankings.problems')}</span>
                  </div>
                )}
                {mode === 'rating' && (
                  <div className="rating-cell">
                    {user.rating > 0 ? (
                      <>
                        <span className="rating-value" style={{ color: getRatingColor(user.rating) }}>
                          {user.rating}
                        </span>
                        {user.max_rating > 0 && (
                          <span className="max-rating">/ {user.max_rating}</span>
                        )}
                        <RatingBadge rating={user.rating} showLabel={false} size="sm" />
                      </>
                    ) : (
                      <span className="rating-unrated">{t('rankings.unrated')}</span>
                    )}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
      {showPagination && (
        <div className="pagination">
          <button
            className="page-btn"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >&lt;</button>
          <span className="page-info">
            {t('common.page').replace('{0}', String(page)).replace('{1}', String(pagination.totalPages))}
          </span>
          <button
            className="page-btn"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
          >&gt;</button>
        </div>
      )}
    </div>
  );
}
