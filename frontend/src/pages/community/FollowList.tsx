import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api/client';
import LoadingSpinner from '../../components/LoadingSpinner';
import { Users, ChevronLeft, ChevronRight } from 'lucide-react';
import { t } from '../../i18n';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useSSRPage } from '../../ssr/useSSRPage';
import './FollowList.css';

interface FollowListSSRData {
  followers?: { users?: any[]; pagination?: any } | null;
  following?: { users?: any[]; pagination?: any } | null;
}

export default function FollowList() {
  const { id, type } = useParams<{ id: string; type: string }>();
  const isFollowers = type === 'followers';
  const ssr = useSSRPage<FollowListSSRData>('followList');
  const firstRunRef = useRef(true);
  const ssrKey = isFollowers ? 'followers' : 'following';
  const ssrList = ssr?.[ssrKey];
  const [users, setUsers] = useState<any[]>(ssrList?.users ?? []);
  const [pagination, setPagination] = useState<any>(ssrList?.pagination ?? null);
  const [loading, setLoading] = useState(!ssrList);
  const [page, setPage] = useState(1);
  const [profileUser, setProfileUser] = useState<{ id: number; username: string } | null>(null);
  useDocumentTitle(isFollowers ? t('follow.followers') : t('follow.followingList'));

  const fetchUsers = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = isFollowers
        ? await api.getFollowers(id, { page, pageSize: 20 })
        : await api.getFollowing(id, { page, pageSize: 20 });
      setUsers(data.users);
      setPagination(data.pagination);
    } catch (e) {
      console.error('Failed to fetch:', e);
    } finally {
      setLoading(false);
    }
  }, [id, isFollowers, page]);

  useEffect(() => {
    // SSR 已注入对应 tab 数据则跳过首次拉取
    if (ssrList && firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    firstRunRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchUsers();
  }, [fetchUsers, ssrList]);

  // 拉一次目标用户的资料以渲染标题中的 username(SSR 没有专门注入此信息)
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await api.getUserById(id);
        if (!cancelled && data?.user) {
          setProfileUser({ id: data.user.id, username: data.user.username });
        }
      } catch {
        // ignore
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  return (
    <div className="follow-list-page">
      <div className="follow-list-header">
        <h1>
          <Users size={22} />
          {isFollowers ? t('follow.followers') : t('follow.followingList')}{profileUser ? ` — ${profileUser.username}` : ''}
        </h1>
        <Link to={`/users/${id}`} className="btn btn-secondary btn-sm">
          {t('follow.backToProfile')}
        </Link>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : users.length === 0 ? (
        <div className="empty-state">
          <p>{isFollowers ? t('follow.noFollowers') : t('follow.noFollowing')}</p>
        </div>
      ) : (
        <div className="follow-grid">
          {users.map((u) => (
            <Link key={u.user_id ?? u.id} to={`/users/${u.user_id ?? u.id}`} className="follow-card">
              {u.avatar_url ? (
                <img src={u.avatar_url} alt={u.username} className="follow-avatar" />
              ) : (
                <div className="follow-avatar placeholder">
                  {u.username.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="follow-info">
                <div className="follow-username">{u.username}</div>
                {u.bio && <div className="follow-bio">{u.bio}</div>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="pagination">
          <button className="btn-icon-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={14} />
          </button>
          <span>{t('common.page').replace('{0}', String(page)).replace('{1}', String(pagination.totalPages))}</span>
          <button className="btn-icon-sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
