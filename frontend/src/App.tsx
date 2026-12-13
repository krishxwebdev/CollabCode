import { createContext, useContext, useEffect, useRef, useState, lazy, Suspense, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, Code2, Copy, FileCode2, FolderOpen,
  LayoutDashboard, LockKeyhole, LogOut, MoreHorizontal, Plus, Search, Settings2, ShieldCheck, Sparkles,
  TerminalSquare, Trash2, Users, Wifi, X, LoaderCircle, ArrowLeft, Clock3, Eye, Link2 } from 'lucide-react';
import { api, RequestError, type User, type Room, type Member, type Invitation, type Role } from './api';
import type { LiveState, Participant } from './provider';
const CodeEditor = lazy(() => import('./Editor').then((m) => ({ default: m.CodeEditor })));

const Session = createContext<{ user: User | null; refresh: () => Promise<void> }>({ user: null, refresh: async () => {} });
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
function date(value: string) { return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function Brand({ small = false }: { small?: boolean }) {
  return <Link to="/" className={`brand ${small ? 'small' : ''}`} aria-label="CollabCode home"><span className="brand-mark"><Code2 size={21} /></span><span>collab<span className="brand-light">code</span><span className="brand-dot">.</span></span></Link>;
}
function ErrorNotice({ children }: { children: ReactNode }) { return children ? <div className="error-notice" role="alert">{children}</div> : null; }
function Loading({ text = 'Loading your workspace…' }: { text?: string }) { return <div className="loading"><LoaderCircle className="spin" size={24} /><p>{text}</p></div>; }
function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={`modal ${wide ? 'wide' : ''}`} onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <div className="modal-title"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div>{children}</dialog>;
}

export function App() {
  const [user, setUser] = useState<User | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  async function refresh() {
    try { setUser(await api<User>('/me')); setError(''); }
    catch (error) { if (error instanceof RequestError && error.status === 401) setUser(null); else throw error; }
  }
  useEffect(() => { refresh().catch((error) => setError(message(error))).finally(() => setLoading(false)); }, []);
  if (loading) return <Loading />;
  if (error) return <div className="center-page"><Brand /><ErrorNotice>{error}</ErrorNotice><button onClick={() => location.reload()} className="button primary">Retry connection</button></div>;
  return <Session.Provider value={{ user, refresh }}><Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace /> : <AuthPage />} />
    <Route path="/" element={<Protected><Dashboard /></Protected>} />
    <Route path="/rooms/:roomId" element={<Protected><RoomPage /></Protected>} />
    <Route path="/invite" element={<Protected><InvitePage /></Protected>} />
    <Route path="*" element={<div className="center-page"><Brand /><h1>Page not found</h1><Link to="/" className="button primary">Back to workspace</Link></div>} />
  </Routes></Session.Provider>;
}
function Protected({ children }: { children: ReactNode }) {
  const { user } = useContext(Session), location = useLocation();
  return user ? children : <Navigate to="/login" replace state={{ next: location.pathname + location.hash }} />;
}
function AuthPage() {
  const { refresh } = useContext(Session), navigate = useNavigate(), location = useLocation();
  const [signup, setSignup] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    const data = new FormData(event.currentTarget);
    try {
      await api(`/auth/${signup ? 'sign-up' : 'sign-in'}/email`, 'POST', {
        email: data.get('email'), password: data.get('password'), ...(signup ? { name: String(data.get('name')).trim() } : {}),
      });
      await refresh();
      const next = location.state?.next;
      navigate(typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/', { replace: true });
    } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <main className="auth-layout"><section className="auth-story"><Brand />
    <div className="auth-story-content"><span className="eyebrow"><span className="status-dot" /> YOUR NEXT IDEA STARTS HERE</span>
      <h1>Great code starts<br />with <em>great company.</em></h1><p>A shared space to solve the tricky bits, learn from each other, and build something that matters.</p>
      <div className="code-preview"><div className="code-preview-bar"><div className="traffic"><i /><i /><i /></div><span>main.js</span><span className="preview-live">● live</span></div>
        <pre><span className="code-comment">// Two minds. One workspace.</span>{'\n'}<span className="code-purple">function</span>{' buildTogether(team) {\n  '}<span className="code-purple">return</span>{' team.map(person => {\n    '}<span className="code-purple">return</span>{' person.ideas + '}<span className="code-green">'a little teamwork'</span>{';\n  });\n}'}</pre>
        <div className="preview-bottom"><span className="avatar mini lavender">Y</span><span className="avatar mini green">F</span><span>You + a friend. Same page.</span></div></div>
      <div className="story-features"><span><Users size={16} /> Made for small teams</span><span><ShieldCheck size={16} /> Private by default</span></div></div>
    <p className="auth-footnote">A little less screen sharing. A lot more building.</p></section>
    <section className="auth-form-side"><div className="auth-card"><span className="eyebrow">LET’S BUILD SOMETHING</span>
      <h2>{signup ? 'Your workspace awaits.' : 'Welcome back.'}</h2><p>{signup ? 'Create an account and bring your ideas together.' : 'Pick up where you and your team left off.'}</p>
      <form onSubmit={submit}>{signup && <label>Your name<input name="name" required minLength={1} maxLength={80} autoComplete="name" placeholder="What should we call you?" /></label>}
        <label>Email address<input name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" /></label>
        <label>Password<input name="password" type="password" required minLength={8} maxLength={128} autoComplete={signup ? 'new-password' : 'current-password'} placeholder="At least 8 characters" /></label>
        <ErrorNotice>{error}</ErrorNotice><button className="button primary full" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin" /> : <>{signup ? 'Create account' : 'Sign in'}<ArrowRight size={17} /></>}</button></form>
      <p className="auth-switch">{signup ? 'Already have an account?' : 'New around here?'} <button className="text-button" onClick={() => { setSignup(!signup); setError(''); }}>{signup ? 'Sign in' : 'Create an account'}</button></p>
      <div className="auth-note"><LockKeyhole size={15} /> Your rooms are only visible to invited members.</div>
    </div></section></main>;
}

const PHASES = [
  { title: '1. HTTP & your first backend', built: 'Express health route and notes CRUD.', used: 'A request has a method, a path, and sometimes a JSON body. Express matches a route and sends a response.', exercise: 'Run npm run lesson:notes and create a note using the original README examples.' },
  { title: '2. Persistent data & SQL', built: 'PostgreSQL tables, foreign keys, migrations, and transactions.', used: 'Rooms and document snapshots are saved on disk. Creating a room also creates its membership and document in one transaction.', exercise: 'Create a room, restart the backend, and verify it still appears.' },
  { title: '3. React & API requests', built: 'Forms, dashboard, navigation, loading states, and useful errors.', used: 'React state updates what you see. The api helper uses fetch to send HTTP requests to Express.', exercise: 'Read frontend/src/api.ts and trace the Create room form to its backend route.' },
  { title: '4. Accounts & permissions', built: 'Better Auth sessions, private rooms, invitations, and roles.', used: 'Authentication identifies you. Authorization checks what you may do. Owners manage a room, editors write, and viewers read.', exercise: 'Invite a second account as viewer and check that it cannot type or rename the room.' },
  { title: '5. The code editor', built: 'Monaco with JavaScript highlighting and local undo.', used: 'Monaco draws the editor. Its text model is bound to Yjs, the shared document model.', exercise: 'Write a small function, select text, and use Ctrl+Z to undo your local edit.' },
  { title: '6. Live collaboration', built: 'Yjs synchronization, WebSockets, participants, and remote cursors.', used: 'WebSockets carry updates. Yjs merges concurrent edits so both browsers agree. Awareness carries temporary cursor and presence information.', exercise: 'Open the same room with two accounts and type in the same line.' },
  { title: '7. Saving & reconnection', built: 'Durable snapshots, save acknowledgements, retries, and live access checks.', used: 'Saved means the database write succeeded. Open tabs retain edits during connection loss and synchronize when access still permits.', exercise: 'Disconnect an open tab, edit, reconnect, and watch saving change to saved.' },
  { title: '8. Verification & release', built: 'API, collaboration, and browser checks; deployment instructions.', used: 'Tests exercise real requests and multiple clients. A public deployment needs HTTPS/WSS and one backend process with durable storage.', exercise: 'Run npm test, npm run build, and npm run test:e2e. Read docs/verification.md for actual results and limits.' },
];
function LearnDialog({ onClose }: { onClose: () => void }) {
  const [selected, setSelected] = useState(0);
  return <Modal title="Build it. Understand it." onClose={onClose} wide><p className="muted">Your project is also your web development course. Take one phase at a time.</p>
    <div className="learning-layout"><nav aria-label="Learning phases">{PHASES.map((phase, index) => <button key={phase.title} className={selected === index ? 'selected' : ''} onClick={() => setSelected(index)}>{phase.title}</button>)}</nav>
      <article><span className="eyebrow">PHASE {selected + 1} / 8</span><h3>{PHASES[selected].title.slice(3)}</h3><h4>What we built</h4><p>{PHASES[selected].built}</p><h4>How you use it</h4><p>{PHASES[selected].used}</p><div className="exercise"><BookOpen size={20} /><div><h4>Try it yourself</h4><p>{PHASES[selected].exercise}</p></div></div></article></div></Modal>;
}
function Sidebar({ onLearn }: { onLearn: () => void }) {
  const { user, refresh } = useContext(Session), navigate = useNavigate();
  const [error, setError] = useState('');
  async function signout() { try { await api('/auth/sign-out', 'POST', {}); await refresh(); navigate('/login'); } catch (error) { setError(message(error)); } }
  return <aside className="sidebar"><Brand /><div className="workspace-label"><span className="workspace-icon">{initials(user!.name)}</span><div>Personal workspace<small>Let’s make something great</small></div><ChevronDown size={14} /></div>
    <span className="nav-label">WORKSPACE</span><nav className="side-nav"><Link to="/" className="active"><LayoutDashboard size={18} /> My rooms <span className="nav-key">⌘ K</span></Link>
      <button onClick={onLearn}><BookOpen size={18} /> Learning guide <ArrowUpRight size={14} /></button></nav>
    <div className="sidebar-tip"><span className="tip-icon"><Sparkles size={17} /></span><h3>Better, together.</h3><p>Your next breakthrough might start with a second pair of eyes.</p><button onClick={onLearn}>Explore how it works <ArrowRight size={14} /></button></div>
    <div className="sidebar-bottom"><div className="local-status"><span className="status-dot" /> A space for your ideas</div><ErrorNotice>{error}</ErrorNotice><div className="user-row"><span className="avatar lavender">{initials(user!.name)}</span><div><strong>{user!.name}</strong><small>{user!.email}</small></div><button className="icon-button" onClick={signout} aria-label="Sign out"><LogOut size={17} /></button></div></div></aside>;
}
function CreateRoom({ onClose, onCreated }: { onClose: () => void; onCreated: (room: Room) => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError('');
    try { onCreated(await api<Room>('/rooms', 'POST', { name: new FormData(e.currentTarget).get('name') })); }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <Modal title="Make room for an idea." onClose={onClose}><p className="muted">Start with one JavaScript file. Invite your people when you’re ready.</p><form onSubmit={submit}>
    <label>Room name<input name="name" placeholder="e.g. Weekend project" required maxLength={80} autoFocus /></label>
    <div className="info-line"><LockKeyhole size={16} /> Private room · Up to 5 members · You’re the owner</div><ErrorNotice>{error}</ErrorNotice>
    <button className="button primary full" disabled={busy}>{busy ? 'Creating…' : 'Create room'}<ArrowRight size={17} /></button></form></Modal>;
}
function Dashboard() {
  const { user, refresh } = useContext(Session), navigate = useNavigate();
  const [rooms, setRooms] = useState<Room[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('all'), [creating, setCreating] = useState(false), [learn, setLearn] = useState(false);
  async function load() { setLoading(true); try { setRooms(await api<Room[]>('/rooms')); setError(''); } catch (error) { setError(message(error)); } finally { setLoading(false); } }
  async function signout() { try { await api('/auth/sign-out', 'POST', {}); await refresh(); navigate('/login'); } catch (error) { setError(message(error)); } }
  useEffect(() => { load(); }, []);
  const visible = rooms.filter((room) => room.name.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || (filter === 'owned' ? room.role === 'owner' : room.role !== 'owner')));
  return <div className="dashboard-layout"><Sidebar onLearn={() => setLearn(true)} /><main className="dashboard-main">
    <header className="topbar"><span><FolderOpen size={16} /> Workspace <span className="breadcrumb-slash">/</span> <strong>My rooms</strong></span><span className="topbar-right"><span className="private-label"><LockKeyhole size={13} /> Private workspace</span><span className="avatar mini lavender">{initials(user!.name)}</span><button className="icon-button" aria-label="Sign out" onClick={signout}><LogOut size={15} /></button></span></header>
    <div className="dashboard-content"><div className="page-heading"><div><span className="eyebrow">YOUR SHARED WORKSPACE</span><h1>Good to see you, {user!.name.split(' ')[0]}<span className="heading-dot">.</span></h1><p>A place for your projects, your people, and your next big idea.</p></div>
      <button className="button primary" onClick={() => setCreating(true)}><Plus size={18} /> Create room</button></div>
      <section className="welcome-banner"><div className="banner-copy"><span className="pill"><span className="status-dot" /> MADE FOR BUILDING TOGETHER</span><h2>Same room.<br /><span>More possibilities.</span></h2><p>Share an editor, swap ideas, and find your flow.<br />Your next great session is one room away.</p><button className="button light" onClick={() => setCreating(true)}>Start a new session <ArrowUpRight size={17} /></button></div>
        <div className="banner-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="art-card"><div className="art-card-top"><div className="traffic"><i /><i /><i /></div><span>together.js</span><Code2 size={16} /></div><div className="art-code"><div><span>01</span><b>const</b> idea = <em>'something great'</em>;</div><div><span>02</span></div><div><span>03</span><b>function</b> collaborate() {'{'}</div><div><span>04</span>  <b>return</b> ideas.<i>buildTogether</i>();</div><div><span>05</span>{'}'}</div></div><div className="art-card-bottom"><span className="status-dot" /> Better code, together <span className="art-avatars"><i>Y</i><i>F</i></span></div></div><span className="floating-cursor cursor-one"><svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1v17l5-5 4 8 3-2-4-7h7Z" fill="currentColor" /></svg><b>Your ideas</b></span><span className="floating-cursor cursor-two"><svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1v17l5-5 4 8 3-2-4-7h7Z" fill="currentColor" /></svg><b>A fresh perspective</b></span></div></section>
      <section className="rooms-section"><div className="section-title"><h2>Your rooms <span className="count-badge">{rooms.length}</span></h2><span className="muted small-text">Pick up where you left off</span></div>
        <div className="room-toolbar"><div className="tabs" role="group" aria-label="Filter rooms">{[['all', 'All rooms'], ['owned', 'Created by you'], ['shared', 'Shared with you']].map(([value, label]) => <button key={value} aria-pressed={filter === value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div>
          <label className="search-input"><Search size={16} /><input aria-label="Search rooms" placeholder="Search rooms…" value={search} onChange={(e) => setSearch(e.target.value)} /></label></div>
        <ErrorNotice>{error}</ErrorNotice>{error && <button className="text-button" onClick={load}>Try again</button>}
        {loading ? <Loading text="Finding your rooms…" /> : <div className="room-grid">{visible.map((room, index) => <Link key={room.id} className="room-card" to={`/rooms/${room.id}`}>
          <div className="room-card-top"><span className={`room-icon tone-${index % 3}`}><Code2 size={24} /></span><span className={`role-badge ${room.role}`}>{room.role}</span></div>
          <h3>{room.name}</h3><p><FileCode2 size={14} /> main.js <span>·</span> JavaScript</p><div className="room-card-bottom"><span><Users size={14} /> {room.memberCount} {room.memberCount === 1 ? 'member' : 'members'}</span><ArrowUpRight size={17} /></div><small><Clock3 size={12} /> Saved {date(room.updatedAt)}</small></Link>)}
          {!rooms.length && !search && filter === 'all' ? <div className="empty-workspace"><span className="empty-icon"><FolderOpen size={28} /></span><h3>Your first room is a fresh start.</h3><p>Create a space for a project, a practice problem,<br />or a good idea you want to explore together.</p><button className="button primary" onClick={() => setCreating(true)}><Plus size={16} /> Create your first room</button></div> : !visible.length ? <div className="empty-workspace"><Search size={26} /><h3>No rooms found</h3><p>Try a different search or room filter.</p></div> : <button className="new-room-card" onClick={() => setCreating(true)}><span><Plus size={24} /></span><strong>Make something new</strong><small>A new room. A new possibility.</small></button>}
        </div>}</section>
      <div className="dashboard-bottom"><span><ShieldCheck size={15} /> Your code stays between you and your team.</span><button className="text-button" onClick={() => setLearn(true)}>New to web development? <ArrowUpRight size={14} /></button></div>
    </div></main>{creating && <CreateRoom onClose={() => setCreating(false)} onCreated={(room) => navigate(`/rooms/${room.id}`)} />}{learn && <LearnDialog onClose={() => setLearn(false)} />}</div>;
}

function InvitePage() {
  const token = useLocation().hash.slice(1), navigate = useNavigate();
  const [invite, setInvite] = useState<{ name: string; role: Role; expiresAt: string }>(), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api<typeof invite>('/invitations/preview', 'POST', { token }).then(setInvite).catch((error) => setError(message(error))); }, [token]);
  async function accept() {
    setBusy(true); try { const room = await api<Room>('/invitations/accept', 'POST', { token }); navigate(`/rooms/${room.id}`, { replace: true }); }
    catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  return <main className="center-page"><Brand /><div className="invite-card"><span className="empty-icon"><Users size={28} /></span><span className="eyebrow">YOU’RE INVITED</span>
    <h1>{invite ? `Join ${invite.name}` : error ? 'This invitation is unavailable.' : 'Checking your invitation…'}</h1>
    {invite && <><p>You’re invited to collaborate as an <strong>{invite.role}</strong>.</p><p className="muted">{invite.role === 'viewer' ? 'You can follow the code and see live changes.' : 'You can write code and collaborate in real time.'}<br />Expires {date(invite.expiresAt)}.</p></>}
    <ErrorNotice>{error}</ErrorNotice>{invite && <button className="button primary full" disabled={busy} onClick={accept}>{busy ? 'Joining…' : 'Accept invitation'}<ArrowRight size={16} /></button>}
    <Link to="/" className="text-button">Back to my rooms</Link></div></main>;
}

function OwnerControls({ room, onClose, onRename, onDeleted }: { room: Room; onClose: () => void; onRename: (name: string) => void; onDeleted: () => void }) {
  const [members, setMembers] = useState<Member[]>([]), [invitations, setInvitations] = useState<Invitation[]>([]), [role, setRole] = useState<Role>('editor');
  const [link, setLink] = useState(''), [copied, setCopied] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('share'), [name, setName] = useState(room.name), [confirmation, setConfirmation] = useState('');
  async function load() { const [m, i] = await Promise.all([api<Member[]>(`/rooms/${room.id}/members`), api<Invitation[]>(`/rooms/${room.id}/invitations`)]); setMembers(m); setInvitations(i); }
  useEffect(() => { load().catch((error) => setError(message(error))); }, [room.id]);
  async function act(fn: () => Promise<void>) { setBusy(true); setError(''); try { await fn(); } catch (error) { setError(message(error)); } finally { setBusy(false); } }
  async function createInvite() { await act(async () => { const result = await api<{ token: string }>(`/rooms/${room.id}/invitations`, 'POST', { role }); setLink(`${location.origin}/invite#${result.token}`); setCopied(false); await load(); }); }
  return <Modal title="Your room, your team." onClose={onClose} wide><div className="tabs modal-tabs">{[['share', 'Invite people'], ['members', 'Members'], ['settings', 'Room settings']].map(([value, label]) => <button key={value} className={tab === value ? 'selected' : ''} onClick={() => { setTab(value); setError(''); }}>{label}</button>)}</div><ErrorNotice>{error}</ErrorNotice>
    {tab === 'share' && <div className="controls-body"><h3>Good ideas deserve good company.</h3><p className="muted">Invite up to five members, including you. Links expire after seven days.</p><label>Invite permission<select value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="editor">Editor — can write code</option><option value="viewer">Viewer — can follow along</option></select></label>
      <button className="button primary" disabled={busy} onClick={createInvite}><Link2 size={16} /> Create invitation link</button>
      {link && <div className="invite-link"><label>Share this link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label><button className="button secondary" onClick={() => act(async () => { await navigator.clipboard.writeText(link); setCopied(true); })}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy link'}</button><small className="muted">The full link is shown once. Create another if you lose it.</small></div>}
      <h4 className="list-heading">Invitations</h4>{!invitations.length && <p className="muted">No invitations yet.</p>}{invitations.map((invite) => <div className="member-row" key={invite.id}><span className="room-icon small-icon"><Link2 size={16} /></span><div><strong>{invite.role} invitation</strong><small>{invite.revokedAt ? 'Revoked' : new Date(invite.expiresAt) < new Date() ? 'Expired' : `Expires ${date(invite.expiresAt)}`}</small></div>{!invite.revokedAt && <button className="text-button" disabled={busy} onClick={() => act(async () => { await api(`/rooms/${room.id}/invitations/${invite.id}`, 'DELETE'); await load(); })}>Revoke</button>}</div>)}</div>}
    {tab === 'members' && <div className="controls-body"><p className="muted">Role changes apply to live connections. The room has one owner.</p>{members.map((member) => <div className="member-row" key={member.id}><span className="avatar lavender">{initials(member.name)}</span><div><strong>{member.name}</strong><small>{member.role === 'owner' ? 'Room owner' : 'Room member'}</small></div>{member.role === 'owner' ? <span className="role-badge owner">owner</span> : <><select aria-label={`Role for ${member.name}`} disabled={busy} value={member.role} onChange={(e) => act(async () => { await api(`/rooms/${room.id}/members/${member.id}`, 'PATCH', { role: e.target.value }); await load(); })}><option value="editor">Editor</option><option value="viewer">Viewer</option></select><button className="icon-button danger-text" disabled={busy} aria-label={`Remove ${member.name}`} onClick={() => act(async () => { await api(`/rooms/${room.id}/members/${member.id}`, 'DELETE'); await load(); })}><X size={17} /></button></>}</div>)}</div>}
    {tab === 'settings' && <div className="controls-body"><form onSubmit={(e) => { e.preventDefault(); act(async () => { await api(`/rooms/${room.id}`, 'PATCH', { name }); onRename(name.trim()); }); }}><label>Room name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label><button className="button secondary" disabled={busy}>Save room name</button></form>
      <div className="danger-zone"><h3>Delete this room</h3><p>This permanently deletes the code, invitations, and memberships. Everyone will be disconnected. This cannot be undone.</p><label>Type “{room.name}” to confirm<input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} placeholder="Room name" /></label><button className="button danger" disabled={busy || confirmation !== room.name} onClick={() => act(async () => { await api(`/rooms/${room.id}`, 'DELETE'); onDeleted(); })}><Trash2 size={16} /> Permanently delete room</button></div></div>}
  </Modal>;
}

function RoomPage() {
  const location = useLocation(), roomId = location.pathname.split('/')[2], navigate = useNavigate(), { user, refresh } = useContext(Session);
  const [room, setRoom] = useState<Room>(), [error, setError] = useState(''), [controls, setControls] = useState(false), [learn, setLearn] = useState(false);
  const [live, setLive] = useState<LiveState>(), [people, setPeople] = useState<Participant[]>([]), [generation, setGeneration] = useState(0), [notice, setNotice] = useState('');
  useEffect(() => { setRoom(undefined); setError(''); api<Room>(`/rooms/${roomId}`).then(setRoom).catch((error) => setError(message(error))); }, [roomId, generation]);
  function leave() { if (live?.save !== 'saved' && !window.confirm('Some changes are unsaved. Leave this room anyway?')) return; navigate('/'); }
  function control(event: Record<string, any>) {
    if (event.type === 'room-renamed') setRoom((room) => room && { ...room, name: event.name });
    if (event.type === 'role-changed') { setNotice('Your role changed. The editor reloaded the accepted shared state; any unaccepted edits were discarded.'); setGeneration((n) => n + 1); }
  }
  if (error) return <div className="center-page"><Brand /><h1>Unable to open this room</h1><ErrorNotice>{error}</ErrorNotice><Link className="button primary" to="/">Back to my rooms</Link></div>;
  if (!room) return <Loading text="Opening your room…" />;
  const role = live?.role ?? room.role;
  const status = live?.connection === 'reconnecting' ? 'Reconnecting' : live?.connection === 'denied' ? 'Access lost' : live?.connection === 'connected' ? 'Connected' : 'Connecting';
  const saveLabel = live?.save === 'saved' ? 'All changes saved' : live?.save === 'save-failed' ? 'Save failed · retrying' : live?.save === 'unsaved' ? 'Unsaved changes' : live?.synced ? 'Saving…' : 'Loading document';
  return <main className="room-layout"><header className="room-header"><Brand small /><span className="header-divider" /><button className="text-button back-button" onClick={leave}><ArrowLeft size={15} /> My rooms</button><div className="room-name"><LockKeyhole size={14} /><h1>{room.name}</h1><span className={`role-badge ${role}`}>{role}</span></div>
    <div className="room-header-actions"><button className="icon-button" aria-label="Open learning guide" onClick={() => setLearn(true)}><BookOpen size={18} /></button>{role === 'owner' && <button className="button primary compact" onClick={() => setControls(true)}><Users size={16} /> Invite & manage</button>}</div></header>
    {notice && <div className="notice-banner">{notice}<button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={15} /></button></div>}
    {live?.message && <div className="error-banner" role="alert">{live.message} <Link to="/login" onClick={() => refresh().catch(() => {})}>Return to sign-in</Link></div>}
    {live?.connection === 'reconnecting' && <div className="notice-banner">Connection lost. You can keep editing in this tab. Closing or refreshing may lose pending edits.</div>}
    <div className="room-body"><aside className="room-sidebar"><span className="nav-label">EXPLORER</span><div className="file-folder"><ChevronDown size={14} /><FolderOpen size={16} /><span>{room.name}</span></div><div className="file-active"><FileCode2 size={17} /><span>main.js</span><span className="js-badge">JS</span></div>
      <div className="participants-heading"><span className="nav-label">IN THIS ROOM</span><span className="count-badge">{people.length}</span></div><div className="participant-list">{people.map((person) => <div className="participant" key={person.id}><span className="avatar" style={{ background: `${person.color}22`, color: person.color }}>{initials(person.name)}<i /></span><div><strong>{person.name}{person.id === user!.id && <span className="muted"> (you)</span>}</strong><small>{person.id === user!.id ? role : 'Connected'}</small></div></div>)}</div>
      <div className="room-help"><span className="tip-icon"><Users size={17} /></span><h3>Think out loud.<br />Build together.</h3><p>{role === 'owner' ? 'Invite someone to join you. Their cursor will appear right here.' : role === 'viewer' ? 'You can follow along as the code changes in real time.' : 'Everyone’s edits merge into the same shared document.'}</p>{role === 'owner' && <button className="text-button" onClick={() => setControls(true)}>Invite a teammate <ArrowUpRight size={14} /></button>}</div></aside>
      <section className="editor-section"><div className="editor-tabbar"><div className="editor-file-tab"><FileCode2 size={16} /><span>main.js</span><span className="tab-dot" /></div><div className="editor-tab-actions"><span className={`connection-label ${live?.connection ?? ''}`}><span className="status-dot" /> {status}</span><button className="icon-button" aria-label="Learn about the editor" onClick={() => setLearn(true)}><MoreHorizontal size={18} /></button></div></div>
        <div className="editor-info"><span><Code2 size={14} /> {role === 'viewer' ? 'Read-only · follow the session live' : 'One file. Shared ideas. Start typing.'}</span><span className={`save-label ${live?.save ?? ''}`} role="status" aria-live="polite">{live?.save === 'saved' ? <Check size={14} /> : <Clock3 size={14} />}{saveLabel}</span></div>
        <Suspense fallback={<Loading text="Loading code editor…" />}><CodeEditor key={`${room.id}-${generation}`} room={room} user={user!} onState={setLive} onParticipants={setPeople} onControl={control} /></Suspense>
      </section></div><footer className="room-global-footer"><span><ShieldCheck size={13} /> Private room <span>·</span> Up to 5 members</span><span>100 KB text limit <span>·</span> {live?.revision ?? 0} saved revision{live?.revision === 1 ? '' : 's'} <span>·</span> JavaScript runner · HTML preview</span></footer>
    {controls && <OwnerControls room={room} onClose={() => setControls(false)} onRename={(name) => setRoom({ ...room, name })} onDeleted={() => navigate('/')} />}{learn && <LearnDialog onClose={() => setLearn(false)} />}
  </main>;
}
