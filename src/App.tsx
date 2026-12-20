import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Activity, AlertCircle, ArrowUpRight, BrainCircuit, CheckCircle2, ChevronLeft,
  ChevronRight, Code2, Database, FileCode2, FileText, FolderGit2, FolderOpen,
  Github, LoaderCircle, MessageSquare, Plus, RefreshCw, Send, Settings,
  ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, Wifi, WifiOff, X, Zap,
} from 'lucide-react';
import {
  approveProposal, applyWorkspaceProposal, checkHealth, getAgentActivity, getApiAccessToken, getApiBaseUrl, getEvolutionStatus, rollbackWorkspaceProposal,
  getMemoryStatus, getRepositoryFile, getRepositoryTree, listRepositories,
  sendChat, setApiAccessToken, setApiBaseUrl, submitLearningFeedback,
} from './lib/api';
import type {
  AgentActivity, ApprovalResponse, ChangeProposal, ChatMessage, HealthResponse,
  Repository, RepositoryEntry,
} from './types';

type Panel = 'chat' | 'projects' | 'memory' | 'activity';
interface ChatEntry extends ChatMessage {
  memoryTurnId?: string;
  feedback?: 'helpful' | 'not_helpful';
}
interface MemoryStatus {
  turnCount: number;
  lessonCount: number;
  latestTurnAt: string | null;
  lessons: Array<{ id: string; createdAt: string; rating: 'helpful' | 'not_helpful'; lesson: string; note: string }>;
}
interface EvolutionStatus {
  mode?: string;
  automaticCodeMutation?: boolean;
  reviewRequired?: boolean;
  capabilities?: string[];
  limitations?: string[];
}
const panelItems: Array<{ id: Panel; label: string; icon: typeof MessageSquare }> = [
  { id: 'chat', label: 'AI Developer', icon: MessageSquare },
  { id: 'projects', label: 'Projeler', icon: FolderGit2 },
  { id: 'memory', label: 'Hafıza & Öğrenme', icon: BrainCircuit },
  { id: 'activity', label: 'Aktivite', icon: Activity },
];

function createMessage(role: ChatMessage['role'], content: string): ChatEntry {
  return { id: crypto.randomUUID(), role, content };
}
function readLocalMessages(): ChatEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('zuno-evolve:messages') || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is ChatEntry =>
      Boolean(item && typeof item.id === 'string' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string')
    ).slice(-60);
  } catch {
    return [];
  }
}
function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export default function App() {
  const [activePanel, setActivePanel] = useState<Panel>('chat');
  const [messages, setMessages] = useState<ChatEntry[]>(readLocalMessages);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [memory, setMemory] = useState<MemoryStatus | null>(null);
  const [evolution, setEvolution] = useState<EvolutionStatus | null>(null);
  const [activity, setActivity] = useState<AgentActivity[]>([]);
  const [proposals, setProposals] = useState<ChangeProposal[]>([]);
  const [notice, setNotice] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl);
  const [serverToken, setServerToken] = useState(getApiAccessToken);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositoriesLoading, setRepositoriesLoading] = useState(false);
  const [repositoriesLoaded, setRepositoriesLoaded] = useState(false);
  const [selectedRepository, setSelectedRepository] = useState<Repository | null>(null);
  const [repositoryFiles, setRepositoryFiles] = useState<RepositoryEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [projectError, setProjectError] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [feedbackBusyId, setFeedbackBusyId] = useState<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const connectionLabel = useMemo(() => {
    if (!health) return 'Bağlantı kontrol ediliyor';
    if (!health.ok) return 'Sunucu kapalı';
    if (!health.configured) return health.provider === 'ollama' ? 'Model hazır değil' : 'AI anahtarı eksik';
    return health.provider === 'ollama' ? 'Yerel AI hazır' : 'AI bağlantısı hazır';
  }, [health]);

  async function refreshStatus() {
    const [healthResult, memoryResult, evolutionResult, activityResult] = await Promise.allSettled([
      checkHealth(), getMemoryStatus(), getEvolutionStatus(), getAgentActivity(),
    ]);
    if (healthResult.status === 'fulfilled') setHealth(healthResult.value);
    if (memoryResult.status === 'fulfilled') setMemory(memoryResult.value);
    if (evolutionResult.status === 'fulfilled') setEvolution(evolutionResult.value as EvolutionStatus);
    if (activityResult.status === 'fulfilled') setActivity(activityResult.value);
  }

  useEffect(() => {
    void refreshStatus();
    const timer = window.setInterval(() => { void refreshStatus(); }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try { localStorage.setItem('zuno-evolve:messages', JSON.stringify(messages.slice(-60))); }
    catch { /* The current conversation remains usable when storage is full. */ }
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy, proposals]);

  useEffect(() => {
    if (activePanel !== 'projects' || !health?.githubConfigured || repositoriesLoaded || repositoriesLoading) return;
    setRepositoriesLoading(true);
    listRepositories()
      .then((items) => { setRepositories(items); setProjectError(''); })
      .catch((error) => setProjectError(error instanceof Error ? error.message : 'GitHub depoları yüklenemedi.'))
      .finally(() => { setRepositoriesLoading(false); setRepositoriesLoaded(true); });
  }, [activePanel, health?.githubConfigured, repositoriesLoaded, repositoriesLoading]);

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const prompt = draft.trim();
    if (!prompt || busy) return;
    const next = [...messages, createMessage('user', prompt)].slice(-30);
    setMessages(next);
    setDraft('');
    setNotice('');
    setBusy(true);
    try {
      const payload: ChatMessage[] = next.map(({ id, role, content }) => ({ id, role, content }));
      const result = await sendChat(payload);
      setMessages((current) => [...current, {
        ...createMessage('assistant', result.message),
        memoryTurnId: result.memoryTurnId,
      }].slice(-60));
      if (result.proposals?.length) setProposals((current) => [...current, ...result.proposals!]);
      void refreshStatus();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'AI isteği başarısız oldu.');
    } finally {
      setBusy(false);
      composerRef.current?.focus();
    }
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  function startNewChat() {
    setMessages([]);
    setProposals([]);
    setNotice('');
    setActivePanel('chat');
    composerRef.current?.focus();
  }

  async function submitFeedback(message: ChatEntry, rating: 'helpful' | 'not_helpful') {
    if (!message.memoryTurnId || feedbackBusyId) return;
    setFeedbackBusyId(message.id);
    try {
      await submitLearningFeedback(message.memoryTurnId, rating);
      setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedback: rating } : item));
      await refreshStatus();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Geri bildirim kaydedilemedi.');
    } finally {
      setFeedbackBusyId(null);
    }
  }

  async function openRepository(repository: Repository) {
    setSelectedRepository(repository);
    setRepositoryFiles([]);
    setSelectedFile('');
    setFileContent('');
    setProjectError('');
    try {
      const [owner, repo] = repository.fullName.split('/');
      const tree = await getRepositoryTree(owner, repo, repository.defaultBranch);
      setRepositoryFiles(tree.entries);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : 'Depo dosyaları okunamadı.');
    }
  }

  async function openRepositoryFile(path: string) {
    if (!selectedRepository) return;
    setSelectedFile(path);
    setFileContent('');
    setFileLoading(true);
    setProjectError('');
    try {
      const [owner, repo] = selectedRepository.fullName.split('/');
      const file = await getRepositoryFile(owner, repo, path);
      setFileContent(file.content);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : 'Dosya açılamadı.');
    } finally {
      setFileLoading(false);
    }
  }

  async function approveChange(proposal: ChangeProposal) {
    setApprovingId(proposal.id);
    setProposals((current) => current.map((item) => item.id === proposal.id ? { ...item, approvalError: undefined } : item));
    try {
      if (proposal.kind === 'workspace') {
        const result = await applyWorkspaceProposal(proposal.id);
        setProposals((current) => current.map((item) => item.id === proposal.id
          ? { ...item, status: 'approved', backupId: result.backupId }
          : item));
      } else {
        const result: ApprovalResponse = await approveProposal(proposal.id);
        setProposals((current) => current.map((item) => item.id === proposal.id
          ? { ...item, status: 'approved', pullRequestUrl: result.pullRequestUrl, pullRequestCreated: result.pullRequestCreated }
          : item));
      }
    } catch (error) {
      setProposals((current) => current.map((item) => item.id === proposal.id
        ? { ...item, approvalError: error instanceof Error ? error.message : 'Onay başarısız.' }
        : item));
    } finally {
      setApprovingId(null);
    }
  }

  async function rollbackChange(proposal: ChangeProposal) {
    setApprovingId(proposal.id);
    setProposals((current) => current.map((item) => item.id === proposal.id ? { ...item, rollbackError: undefined } : item));
    try {
      await rollbackWorkspaceProposal(proposal.id);
      setProposals((current) => current.map((item) => item.id === proposal.id
        ? { ...item, rolledBack: true }
        : item));
    } catch (error) {
      setProposals((current) => current.map((item) => item.id === proposal.id
        ? { ...item, rollbackError: error instanceof Error ? error.message : 'Geri alma başarısız.' }
        : item));
    } finally {
      setApprovingId(null);
    }
  }

  function saveServerAddress(event: FormEvent) {
    event.preventDefault();
    const value = serverUrl.trim();
    if (value) {
      try {
        const parsed = new URL(value);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      } catch {
        setNotice('Geçerli bir http:// veya https:// sunucu adresi gir.');
        return;
      }
    }
    try {
      setApiBaseUrl(value);
      setApiAccessToken(serverToken.trim());
      window.location.reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sunucu adresi kaydedilemedi.');
    }
  }

  const pendingProposalCount = proposals.filter((proposal) => proposal.status === 'pending').length;

  return (
    <div className="evolve-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setActivePanel('chat')} aria-label="ZUNO EVOLVE ana ekran">
          <span className="brand-symbol"><BrainCircuit size={21} /></span>
          <span className="brand-word">ZUNO <b>EVOLVE</b><small>AI DEVELOPER</small></span>
        </button>
        <button className="new-chat" onClick={startNewChat}><Plus size={17} /> Yeni sohbet</button>
        <div className="nav-caption">ÇALIŞMA ALANI</div>
        <nav className="main-nav">
          {panelItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${activePanel === id ? 'active' : ''}`} onClick={() => setActivePanel(id)}>
              <Icon size={17} /><span>{label}</span>
              {id === 'projects' && health?.githubConfigured && <span className="nav-dot" />}
              {id === 'memory' && memory?.lessonCount ? <small>{memory.lessonCount}</small> : null}
              {id === 'chat' && pendingProposalCount > 0 && <small>{pendingProposalCount}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-runtime">
          <span className={health?.configured ? 'runtime-light ready' : 'runtime-light'} />
          <div><strong>{connectionLabel}</strong><small>{health?.model || 'Model bilgisi bekleniyor'}</small></div>
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Ayarlar"><Settings size={16} /></button>
        </div>
        <div className="sidebar-foot">ZUNO SYSTEMS <span>·</span> EVOLVE CORE</div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{panelItems.find((item) => item.id === activePanel)?.label}</strong></div>
          <div className="topbar-right">
            <span className={health?.configured ? 'connection-pill online' : 'connection-pill'}>
              {health?.configured ? <Wifi size={13} /> : <WifiOff size={13} />}{connectionLabel}
            </span>
            <button className="icon-button" onClick={() => void refreshStatus()} aria-label="Durumu yenile"><RefreshCw size={16} /></button>
            <button className="icon-button settings-trigger" onClick={() => setSettingsOpen(true)} aria-label="Ayarlar"><Settings size={17} /></button>
          </div>
        </header>

        {activePanel === 'chat' && (
          <section className="chat-workspace">
            {messages.length === 0 ? (
              <div className="welcome">
                <div className="welcome-mark"><BrainCircuit size={31} /></div>
                <div className="eyebrow">AUTONOMOUS DEVELOPER INTELLIGENCE</div>
                <h1>Fikirlerini koda,<br /><span>kodlarını çözüme</span> dönüştür.</h1>
                <p>ZUNO EVOLVE projelerini analiz eder, kodlarını anlar ve güvenli geliştirme önerileri hazırlar.</p>
                <div className="quick-prompts">
                  <button onClick={() => setDraft('Projemin mimarisini incele ve geliştirme planı hazırla.')}><FolderOpen size={17} /><span><b>Projeyi analiz et</b><small>Dosyaları ve mimariyi keşfet</small></span><ChevronRight size={15} /></button>
                  <button onClick={() => setDraft('Bu projedeki hataları bul ve düzeltme önerileri hazırla.')}><Code2 size={17} /><span><b>Hata ara</b><small>Riskleri ve sorunları tespit et</small></span><ChevronRight size={15} /></button>
                  <button onClick={() => setDraft('Bu yazılım için yeni bir özellik planla ve uygulanabilir adımlara böl.')}><Sparkles size={17} /><span><b>Yeni özellik geliştir</b><small>Planla, üret ve doğrula</small></span><ChevronRight size={15} /></button>
                </div>
                <div className="welcome-foot"><ShieldCheck size={14} /> Değişiklikler inceleme ve onay olmadan uygulanmaz.</div>
              </div>
            ) : (
              <div className="conversation">
                <div className="conversation-title"><div><span className="eyebrow">ZUNO SESSION</span><h1>Geliştirme oturumu</h1></div><button className="quiet-button" onClick={startNewChat}><Plus size={15} /> Yeni oturum</button></div>
                {messages.map((message) => (
                  <article className={`message ${message.role}`} key={message.id}>
                    <div className={`message-avatar ${message.role}`}>{message.role === 'assistant' ? <BrainCircuit size={17} /> : 'S'}</div>
                    <div className="message-content">
                      <div className="message-meta"><b>{message.role === 'assistant' ? 'ZUNO EVOLVE' : 'Sen'}</b><time>{message.role === 'assistant' ? 'AI Developer' : 'İstek'}</time></div>
                      <p>{message.content}</p>
                      {message.role === 'assistant' && message.memoryTurnId && (
                        <div className="message-feedback">
                          <span>{message.feedback ? 'Geri bildirimin kaydedildi' : 'Bu yanıt faydalı mı?'}</span>
                          <button className={message.feedback === 'helpful' ? 'selected' : ''} disabled={Boolean(message.feedback) || feedbackBusyId === message.id} onClick={() => void submitFeedback(message, 'helpful')} aria-label="Faydalı"><ThumbsUp size={14} /></button>
                          <button className={message.feedback === 'not_helpful' ? 'selected' : ''} disabled={Boolean(message.feedback) || feedbackBusyId === message.id} onClick={() => void submitFeedback(message, 'not_helpful')} aria-label="Faydalı değil"><ThumbsDown size={14} /></button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {proposals.map((proposal) => (
                  <article className="proposal-card" key={proposal.id}>
                    <div className="proposal-head"><span className="proposal-icon"><Github size={17} /></span><div><b>Kod değişikliği önerisi</b><small>{proposal.fullName} · {proposal.path}</small></div><span className={`proposal-state ${proposal.status}`}>{proposal.status === 'approved' ? (proposal.kind === 'workspace' ? 'Yerel olarak uygulandı' : 'Onaylandı') : 'İnceleme gerekli'}</span></div>
                    <p>{proposal.summary}</p>
                    <details><summary>Dosya değişikliğini incele</summary><div className="diff-grid"><div><small>ÖNCEKİ</small><pre>{proposal.originalContent || 'Yeni dosya'}</pre></div><div><small>ÖNERİLEN</small><pre>{proposal.proposedContent}</pre></div></div></details>
                    {proposal.approvalError && <div className="inline-error"><AlertCircle size={14} />{proposal.approvalError}</div>}
                    {proposal.rollbackError && <div className="inline-error"><AlertCircle size={14} />{proposal.rollbackError}</div>}
                    {proposal.status === 'approved' ? (
                      proposal.kind === 'workspace'
                        ? <div className="local-patch-done"><span className="primary-link"><CheckCircle2 size={15} /> {proposal.rolledBack ? 'Yerel değişiklikler geri alındı' : 'Yerel dosyalar uygulandı · yedek alındı'}</span>{!proposal.rolledBack && <button className="quiet-button" disabled={approvingId === proposal.id} onClick={() => void rollbackChange(proposal)}>{approvingId === proposal.id ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} Geri al</button>}</div>
                        : <a className="primary-link" href={proposal.pullRequestUrl} target="_blank" rel="noreferrer">Pull Request'i aç <ArrowUpRight size={15} /></a>
                    ) : (
                      <button className="approve-button" disabled={approvingId === proposal.id} onClick={() => void approveChange(proposal)}>
                        {approvingId === proposal.id ? <LoaderCircle size={15} className="spin" /> : <CheckCircle2 size={15} />} Öneriyi onayla ve PR oluştur
                      </button>
                    )}
                  </article>
                ))}
                {busy && <div className="message assistant"><div className="message-avatar assistant"><BrainCircuit size={17} /></div><div className="message-content"><div className="message-meta"><b>ZUNO EVOLVE</b><time>Analiz ediyor</time></div><div className="thinking"><i /><i /><i /></div></div></div>}
                {notice && <div className="notice"><AlertCircle size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Kapat"><X size={14} /></button></div>}
                <div ref={bottomRef} />
              </div>
            )}
            {notice && messages.length === 0 && <div className="notice"><AlertCircle size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Kapat"><X size={14} /></button></div>}
            <form className="composer" onSubmit={(event) => void sendMessage(event)}>
              <textarea ref={composerRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onComposerKeyDown} placeholder="Bir proje, hata veya kodlama görevi anlat..." rows={1} disabled={busy} />
              <div className="composer-bottom"><span><Code2 size={13} /> Enter gönderir · Shift + Enter yeni satır</span><button type="submit" className="send-button" disabled={!draft.trim() || busy} aria-label="Gönder">{busy ? <LoaderCircle size={17} className="spin" /> : <Send size={17} />}</button></div>
            </form>
            <div className="composer-note"><ShieldCheck size={13} /> Önemli kod değişikliklerini uygulamadan önce incele.</div>
          </section>
        )}

        {activePanel === 'projects' && (
          <section className="panel-page">
            <div className="page-heading"><div><span className="eyebrow">CODEBASE EXPLORER</span><h1>Projeler</h1><p>GitHub depolarını ve kaynak dosyalarını incele.</p></div><button className="quiet-button" onClick={() => { setRepositoriesLoaded(false); setRepositories([]); setSelectedRepository(null); }}><RefreshCw size={15} /> Yenile</button></div>
            {!health?.githubConfigured ? (
              <div className="empty-panel"><Github size={27} /><h2>GitHub bağlantısı gerekli</h2><p>Sunucunun .env dosyasına, yalnızca gerekli depolara erişen bir GitHub token'ı ekle.</p><code>GITHUB_TOKEN=github_pat_...</code><small>Token yalnızca sunucuda kalır; tarayıcıya gönderilmez.</small></div>
            ) : projectError ? <div className="notice"><AlertCircle size={15} />{projectError}</div> : selectedRepository ? (
              <div className="repo-explorer">
                <div className="file-browser">
                  <button className="back-link" onClick={() => { setSelectedRepository(null); setSelectedFile(''); }}><ChevronLeft size={15} /> Depolara dön</button>
                  <div className="repo-title"><Github size={17} /><div><b>{selectedRepository.name}</b><small>{selectedRepository.fullName}</small></div></div>
                  <div className="file-list">{repositoryFiles.map((file) => <button key={file.path} className={selectedFile === file.path ? 'file-item active' : 'file-item'} onClick={() => void openRepositoryFile(file.path)}><FileCode2 size={14} /><span>{file.path}</span></button>)}</div>
                </div>
                <div className="file-view"><div className="file-view-head"><FileText size={15} /><span>{selectedFile || 'Dosya seç'}</span></div>{fileLoading ? <div className="loading-state"><LoaderCircle className="spin" /> Dosya okunuyor...</div> : selectedFile ? <pre>{fileContent}</pre> : <div className="empty-file"><Code2 size={25} /><b>Bir kaynak dosyası seç</b><span>En fazla 100 KB boyutunda metin dosyaları gösterilir.</span></div>}</div>
              </div>
            ) : repositoriesLoading ? <div className="loading-state"><LoaderCircle className="spin" /> Depolar yükleniyor...</div> : repositories.length === 0 ? <div className="empty-panel"><FolderGit2 size={27} /><h2>Depo bulunamadı</h2><p>GitHub token izinlerini ve hesap bağlantısını kontrol et.</p></div> : (
              <div className="repository-grid">{repositories.map((repository) => <button className="repository-card" key={repository.id} onClick={() => void openRepository(repository)}><div className="repo-card-icon"><Github size={18} /><span>{repository.private ? 'Özel' : 'Herkese açık'}</span></div><b>{repository.name}</b><small>{repository.fullName}</small><p>{repository.description || 'Açıklama eklenmemiş.'}</p><div className="repo-card-foot"><span>{repository.language || 'Kaynak kodu'}</span><span>Depoyu aç <ArrowUpRight size={13} /></span></div></button>)}</div>
            )}
          </section>
        )}

        {activePanel === 'memory' && (
          <section className="panel-page">
            <div className="page-heading"><div><span className="eyebrow">EXPERIENCE ENGINE</span><h1>Hafıza & Öğrenme</h1><p>ZUNO'nun kaydettiği deneyimler ve geri bildirim dersleri.</p></div><button className="quiet-button" onClick={() => void refreshStatus()}><RefreshCw size={15} /> Yenile</button></div>
            <div className="stat-grid">
              <div className="stat-card"><Database size={18} /><strong>{memory?.turnCount ?? '—'}</strong><span>Kaydedilen etkileşim</span></div>
              <div className="stat-card"><BrainCircuit size={18} /><strong>{memory?.lessonCount ?? '—'}</strong><span>Öğrenilen ders</span></div>
              <div className="stat-card"><Zap size={18} /><strong>{evolution?.mode === 'feedback-driven' ? 'Aktif' : '—'}</strong><span>Öğrenme modu</span></div>
            </div>
            <div className="learning-explainer"><div className="learning-icon"><BrainCircuit size={21} /></div><div><b>Deneyimden öğrenme</b><p>Konuşmalar yerel hafızaya kaydedilir. Benzer görevlerde ilgili geçmiş deneyimler tekrar kullanılır. Yanıtlara verdiğin faydalı / faydalı değil geri bildirimi kalıcı derslere dönüştürülür.</p></div></div>
            <div className="section-title"><h2>Son öğrenilen dersler</h2><span>{memory?.lessons?.length ?? 0} kayıt</span></div>
            {memory?.lessons?.length ? <div className="lesson-list">{memory.lessons.map((lesson) => <article className="lesson-card" key={lesson.id}><div className={lesson.rating === 'helpful' ? 'lesson-mark positive' : 'lesson-mark negative'}>{lesson.rating === 'helpful' ? <ThumbsUp size={15} /> : <ThumbsDown size={15} />}</div><div><b>{lesson.lesson}</b><small>{formatTime(lesson.createdAt)}</small></div></article>)}</div> : <div className="empty-panel compact"><BrainCircuit size={24} /><h2>Henüz öğrenilmiş ders yok</h2><p>AI yanıtlarına geri bildirim verdiğinde bu bölüm dolmaya başlayacak.</p></div>}
            <div className="limits-card"><ShieldCheck size={17} /><div><b>Güvenli gelişim sınırı</b><p>Bu sürüm hafıza ve geri bildirim üzerinden gelişir; temel modeli kendi kendine yeniden eğitmez ve üretim kodunu izinsiz değiştirmez. Kod değişiklikleri inceleme ve onay gerektirir.</p></div></div>
          </section>
        )}

        {activePanel === 'activity' && (
          <section className="panel-page">
            <div className="page-heading"><div><span className="eyebrow">TASK MONITOR</span><h1>Aktivite</h1><p>AI görevlerinin ve araç adımlarının son durumu.</p></div><button className="quiet-button" onClick={() => void refreshStatus()}><RefreshCw size={15} /> Yenile</button></div>
            <div className="activity-list">{activity.length ? activity.map((item) => <article className="activity-card" key={item.id}><div className={`activity-mark ${item.status}`}>{item.status === 'failed' ? <AlertCircle size={15} /> : item.status === 'completed' ? <CheckCircle2 size={15} /> : <Activity size={15} />}</div><div><b>{item.title}</b><p>{item.detail}</p><small>{formatTime(item.timestamp)}</small></div><span className={`activity-state ${item.status}`}>{item.status === 'running' ? 'Çalışıyor' : item.status === 'completed' ? 'Tamamlandı' : item.status === 'failed' ? 'Hata' : 'Bilgi'}</span></article>) : <div className="empty-panel compact"><Activity size={24} /><h2>Henüz aktivite yok</h2><p>Bir görev başlattığında işlem adımları burada görünecek.</p></div>}</div>
          </section>
        )}

        <footer className="main-footer"><span>ZUNO EVOLVE <i>·</i> BUILD YOUR NEXT IDEA</span><span><ShieldCheck size={12} /> İnceleme odaklı AI Developer</span></footer>
      </main>

      <nav className="mobile-nav">
        {panelItems.map(({ id, label, icon: Icon }) => <button key={id} className={activePanel === id ? 'active' : ''} onClick={() => setActivePanel(id)}><Icon size={18} /><span>{label === 'Hafıza & Öğrenme' ? 'Hafıza' : label === 'AI Developer' ? 'Sohbet' : label}</span></button>)}
      </nav>

      {settingsOpen && (
        <div className="modal-backdrop" onMouseDown={() => setSettingsOpen(false)}>
          <section className="settings-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-heading"><div><span className="eyebrow">CONNECTION</span><h2>Bağlantı ayarları</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Kapat"><X size={18} /></button></div>
            <form onSubmit={saveServerAddress}>
              <label htmlFor="server-url">ZUNO sunucu adresi</label>
              <p>Android cihazını PC'de çalışan aynı AI çekirdeğine bağlamak için sunucunun HTTPS adresini veya aynı Wi-Fi ağındaki PC adresini gir.</p>
              <input id="server-url" value={serverUrl} onChange={(event) => setServerUrl(event.target.value)} placeholder="http://192.168.1.20:8787" autoCapitalize="none" autoCorrect="off" />
              <label htmlFor="server-token" className="token-label">ZUNO erişim token'ı</label>
              <input id="server-token" type="password" value={serverToken} onChange={(event) => setServerToken(event.target.value)} placeholder="Sunucudaki ZUNO_ACCESS_TOKEN" autoCapitalize="none" autoCorrect="off" />
              <small className="token-hint">Token bu tarayıcı oturumunda saklanır ve API isteklerinde Bearer token olarak kullanılır.</small>
              <button className="primary-button" type="submit">Kaydet ve yeniden bağlan</button>
            </form>
            <div className="setting-status"><span>AI sağlayıcısı</span><b>{health?.provider || 'Bilinmiyor'} · {health?.model || 'Model yok'}</b></div>
            <div className="setting-status"><span>GitHub</span><b>{health?.githubConfigured ? 'Bağlı' : 'Bağlı değil'}</b></div>
            <div className="setting-status"><span>API</span><b className={health?.ok ? 'status-good' : 'status-bad'}>{health?.ok ? 'Çevrimiçi' : 'Çevrimdışı'}</b></div>
            <small className="security-note"><ShieldCheck size={14} /> Gizli anahtarlar uygulamaya gömülmez; sunucuda saklanır. İnternete açarken kimlik doğrulama ve HTTPS kullan.</small>
          </section>
        </div>
      )}
    </div>
  );
}
