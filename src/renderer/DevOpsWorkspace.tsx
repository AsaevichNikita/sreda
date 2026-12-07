import { useEffect, useRef, useState, type ComponentProps, type FormEvent } from "react";
import { Plus, Settings2, X } from "lucide-react";
import type { DevOpsEnvironment, DevOpsPreferences, DevOpsTunnel, DevOpsTunnelStatus } from "../shared/devops";
import { DevOpsView } from "./DevOpsView";
import { actionError } from "../shared/action-error";

type Props = Omit<ComponentProps<typeof DevOpsView>, "environment" | "hasProject" | "onOpenProject"> & {
  workspaceRoot?: string;
  branch: string;
  onOpenProject: (path?: string) => void;
};

const defaultPreferences: DevOpsPreferences = { runtime: "docker" };

export function DevOpsWorkspace({
  preferences, onRemember, visible, workspaceRoot, branch, onOpenProject, ...props
}: Props) {
  const ru = props.locale === "ru";
  const [settings, setSettings] = useState(preferences ?? defaultPreferences);
  const latest = useRef(settings);
  const saved = useRef(settings);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<DevOpsEnvironment>();
  const environments = settings.environments ?? [];
  const active = environments.find(env => env.id === settings.activeEnvironment);

  function save(next: DevOpsPreferences) {
    latest.current = next;
    setSettings(next);
    setError("");
    const operation = writes.current.catch(() => {}).then(async () => {
      try {
        await onRemember(next);
        saved.current = next;
      } catch (failure) {
        if (latest.current === next) {
          latest.current = saved.current;
          setSettings(saved.current);
          setError(actionError(failure, props.locale));
        }
        throw failure;
      }
    });
    writes.current = operation;
    return operation;
  }
  function activate(id?: string) {
    if (latest.current.activeEnvironment !== id) {
      void save({ ...latest.current, activeEnvironment: id }).catch(() => {});
    }
  }
  function rememberEnvironment(id: string, value: DevOpsPreferences) {
    const next = latest.current;
    const connection = value.kubernetes;
    const environments = next.environments ?? [];
    if (!connection || !environments.some(env => env.id === id)) return Promise.resolve();
    return save({ ...next, environments: environments.map(env =>
      env.id === id ? { ...env, connection } : env) });
  }
  function editNew() {
    setEditing({ id: crypto.randomUUID(), name: "", connection: active?.connection ??
      settings.kubernetes ?? { context: "", namespace: "" },
      workspace: workspaceRoot ? { root: workspaceRoot, branch } : undefined,
      valuesFiles: [],
    });
  }
  async function saveProfile(env: DevOpsEnvironment) {
    const next = latest.current;
    const profiles = next.environments ?? [];
    await save({ ...next, activeEnvironment: env.id, environments: profiles.some(item => item.id === env.id)
      ? profiles.map(item => item.id === env.id ? env : item) : [...profiles, env] });
    setEditing(undefined);
  }
  async function removeProfile(id: string) {
    const next = latest.current;
    await save({ ...next, activeEnvironment: next.activeEnvironment === id ? undefined : next.activeEnvironment,
      environments: next.environments?.filter(item => item.id !== id) });
    setEditing(undefined);
  }

  return <section className="devops-workspace" hidden={!visible}>
    <div className="devops-environment-bar">
      <div role="tablist" aria-label={ru ? "Окружения" : "Environments"}
        onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
          const current = tabs.indexOf(event.target as HTMLButtonElement);
          if (current < 0) return;
          event.preventDefault();
          const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
            : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
          tabs[index].focus();
          tabs[index].click();
        }}>
        {[{ id: "", name: ru ? "Подключение CLI" : "CLI connection" }, ...environments].map(env => {
          const chosen = (active?.id ?? "") === env.id;
          return <button type="button" key={env.id} role="tab" id={"map-tab-" + env.id}
            tabIndex={chosen ? 0 : -1} aria-selected={chosen} aria-controls={"map-env-" + env.id}
            title={env.name} onClick={() => activate(env.id || undefined)}>{env.name}</button>;
        })}
      </div>
      <button type="button" onClick={editNew}><Plus size={15} />{ru ? "Новое окружение" : "New environment"}</button>
      {active && <button type="button" onClick={() => setEditing(active)}><Settings2 size={15} />
        {ru ? "Профиль" : "Profile"}</button>}
    </div>
    {error && <div className="devops-feedback devops-error" role="alert">{error}</div>}
    {[undefined, ...environments].map(env => {
      const current = env?.id === active?.id;
      const shown = visible && current;
      const hasProject = !!workspaceRoot && (!env || env.workspace?.root === workspaceRoot);
      return <div key={env?.id ?? "cli"} id={"map-env-" + (env?.id ?? "")} role="tabpanel"
        aria-labelledby={"map-tab-" + (env?.id ?? "")} className="devops-environment-view" hidden={!shown}>
        {env && !hasProject && <div className="devops-feedback">
          <span>{env.workspace ? (ru ? "Для сравнения откройте связанный проект." : "Open the linked project to compare.")
            : (ru ? "Привяжите проект в профиле для сравнения с YAML." : "Link a project in the profile to compare with YAML.")}</span>
          {env.workspace ? <button type="button" onClick={() => onOpenProject(env.workspace?.root)}>
            {ru ? "Открыть связанный проект" : "Open linked project"}
          </button> : <button type="button" onClick={() => setEditing(env)}>
            {ru ? "Настроить профиль" : "Edit profile"}
          </button>}
        </div>}
        {env?.tunnel && shown && <EnvironmentTunnel profile={env} locale={props.locale} />}
        <DevOpsView {...props} environment={env} visible={shown} hasProject={hasProject}
          onOpenProject={() => onOpenProject(env?.workspace?.root)}
          preferences={env ? { runtime: "kubernetes", kubernetes: env.connection } : settings}
          compareFile={current ? props.compareFile : null}
          onSnapshot={shown ? props.onSnapshot : undefined}
          onRemember={value => env ? rememberEnvironment(env.id, value) : save({
            ...latest.current, runtime: value.runtime, kubernetes: value.kubernetes,
          })} />
      </div>;
    })}
    {editing && <EnvironmentDialog key={editing.id} environment={editing} root={workspaceRoot} branch={branch}
      locale={props.locale} existing={environments.some(env => env.id === editing.id)}
      onClose={() => setEditing(undefined)} onSave={saveProfile} onRemove={removeProfile} />}
  </section>;
}

function EnvironmentTunnel({ profile, locale }: { profile: DevOpsEnvironment; locale: Props["locale"] }) {
  const ru = locale === "ru";
  const [status, setStatus] = useState<DevOpsTunnelStatus>("stopped");
  const [error, setError] = useState("");
  const request = useRef(0);
  const labels: Record<DevOpsTunnelStatus, string> = {
    stopped: ru ? "Остановлен" : "Stopped",
    starting: ru ? "Подключение…" : "Connecting…",
    listening: ru ? "Локальный порт открыт" : "Local port listening",
    "host-key": ru ? "Проверьте ключ SSH-сервера в known_hosts" : "Check the SSH host key in known_hosts",
    authentication: ru ? "Проверьте пользователя и ключ SSH или ssh-agent" : "Check the SSH user and key or ssh-agent",
    "port-in-use": ru ? "Локальный порт занят. Укажите другой порт в профиле" : "The local port is in use. Choose another port in the profile",
    "connection-failed": ru ? "Проверьте адрес SSH-сервера и разрешение на проброс порта" : "Check the SSH server address and forwarding permissions",
  };
  useEffect(() => {
    let active = true;
    const poll = () => {
      const current = request.current;
      void window.sreda.devopsTunnel(profile.id).then(result => {
        if (active && request.current === current) setStatus(result);
      }).catch(() => { /* An explicit action reports its error. */ });
    };
    poll();
    const timer = setInterval(poll, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [profile.id, profile.tunnel]);
  function toggle() {
    const id = ++request.current;
    const action = status === "starting" || status === "listening" ? "stop" : "start";
    setError("");
    if (action === "start") setStatus("starting");
    void window.sreda.devopsTunnel(profile.id, action).then(result => {
      if (request.current === id) setStatus(result);
    }).catch(failure => {
      if (request.current !== id) return;
      setStatus("stopped");
      setError(actionError(failure, locale));
    });
  }
  return <div className="devops-feedback devops-tunnel">
    <span>SSH · 127.0.0.1:{profile.tunnel?.localPort}</span>
    <span role="status">{error || labels[status]}</span>
    <button type="button" onClick={toggle}>
      {status === "starting" || status === "listening"
        ? (ru ? "Остановить туннель" : "Stop tunnel") : (ru ? "Запустить туннель" : "Start tunnel")}
    </button>
  </div>;
}

const defaultTunnel: DevOpsTunnel = {
  destination: "", sshPort: 22, localPort: 16443, remoteHost: "127.0.0.1", remotePort: 6443,
};

function EnvironmentDialog({ environment, root, branch, locale, existing, onClose, onSave, onRemove }: {
  environment: DevOpsEnvironment;
  root?: string;
  branch: string;
  locale: Props["locale"];
  existing: boolean;
  onClose: () => void;
  onSave: (profile: DevOpsEnvironment) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const ru = locale === "ru";
  const dialog = useRef<HTMLDialogElement>(null);
  const [profile, setProfile] = useState(environment);
  const [values, setValues] = useState(environment.valuesFiles.join("\n"));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [contexts, setContexts] = useState<string[]>([]);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let active = true;
    const target = { ...profile.connection, runtime: "kubernetes" as const, observations: false, relay: "" };
    void window.sreda.listDevOpsKubeContexts(target).then(result => {
      if (active) setContexts(result);
    }).catch(() => { /* Selecting a kubeconfig reports failures inline. */ });
    return () => { active = false; };
  }, [profile.connection.kubeconfig]);
  function update(patch: Partial<DevOpsEnvironment>) {
    setProfile(current => ({ ...current, ...patch }));
  }
  async function run(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(actionError(failure, locale)); }
    finally { setPending(false); }
  }
  function chooseConfig() {
    void run(async () => {
      const config = await window.sreda.chooseDevOpsKubeconfig();
      if (!config) return;
      setContexts(config.contexts);
      update({ connection: { kubeconfig: config.file,
        context: config.current || config.contexts[0] || "",
        namespace: profile.connection.kubeconfig === config.file ? profile.connection.namespace : "",
      } });
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const candidate = {
      ...profile, name: profile.name.trim(), chart: profile.chart?.trim(), release: profile.release?.trim(),
      overlay: profile.overlay?.trim(), valuesFiles: values.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
      connection: { ...profile.connection, context: profile.connection.context.trim() },
    };
    if (!candidate.name || (candidate.overlay && (candidate.chart || candidate.release || candidate.valuesFiles.length))) {
      setError(actionError(new Error("DEVOPS_PROFILE_INPUT"), locale));
      return;
    }
    void run(() => onSave(candidate));
  }
  return <dialog ref={dialog} className="modal devops-environment-dialog" onClose={onClose} aria-labelledby="environment-title">
    <div className="modal-heading">
      <h2 id="environment-title">{ru ? "Профиль окружения" : "Environment profile"}</h2>
      <button type="button" aria-label={ru ? "Закрыть" : "Close"} onClick={onClose}><X size={16} /></button>
    </div>
    <form onSubmit={submit}>
      <label>{ru ? "Название" : "Name"}
        <input required maxLength={100} autoFocus value={profile.name} onChange={event => update({ name: event.target.value })} />
      </label>
      <div className="devops-profile-kubeconfig">
        <label>kubeconfig
          <input readOnly value={profile.connection.kubeconfig ?? ""} placeholder={ru ? "Системный kubeconfig" : "System kubeconfig"} />
        </label>
        <button type="button" disabled={pending} onClick={chooseConfig}>{ru ? "Выбрать kubeconfig" : "Choose kubeconfig"}</button>
        {profile.connection.kubeconfig && <button type="button"
          onClick={() => update({ connection: { context: "", namespace: "" } })}>{ru ? "Системный" : "System"}</button>}
      </div>
      <div className="devops-profile-fields">
        <label>{ru ? "Контекст" : "Context"}
          <input list="environment-contexts" value={profile.connection.context} maxLength={300} disabled={pending}
            placeholder={ru ? "Текущий контекст CLI" : "Current CLI context"}
            onChange={event => update({ connection: { ...profile.connection, context: event.target.value } })} />
          <datalist id="environment-contexts">{contexts.map(context => <option key={context} value={context} />)}</datalist>
        </label>
        <label>Namespace
          <input value={profile.connection.namespace} maxLength={63} disabled={pending} placeholder={ru ? "Все пространства имён" : "All namespaces"}
            onChange={event => update({ connection: { ...profile.connection, namespace: event.target.value.trim() } })} />
        </label>
      </div>
      <label>{ru ? "Папка проекта" : "Project folder"}
        <input readOnly value={profile.workspace?.root ?? ""} placeholder={ru ? "Не привязан" : "Unlinked"} />
      </label>
      {root && profile.workspace?.root !== root && <button type="button"
        onClick={() => update({ workspace: { root, branch } })}>{ru ? "Привязать открытый проект" : "Link open project"}</button>}
      {profile.workspace && <label>{ru ? "Ветка Git" : "Git branch"}
        <input maxLength={255} value={profile.workspace.branch}
          onChange={event => update({ workspace: { root: profile.workspace!.root, branch: event.target.value.trim() } })} />
      </label>}
      <div className="devops-profile-fields">
        <label>{ru ? "Каталог чарта" : "Chart directory"}
          <input value={profile.chart ?? ""} placeholder={ru ? "От корня проекта" : "Relative to the project root"}
            onChange={event => update({ chart: event.target.value })} />
        </label>
        <label>{ru ? "Имя Helm-релиза" : "Helm release name"}
          <input value={profile.release ?? ""} placeholder={ru ? "Имя чарта" : "Chart name"}
            onChange={event => update({ release: event.target.value })} />
        </label>
      </div>
      <label>{ru ? "Файлы values по порядку, по одному пути на строку" : "Values files in order, one path per line"}
        <textarea rows={2} value={values} onChange={event => setValues(event.target.value)} />
      </label>
      <label>Kustomization YAML
        <input value={profile.overlay ?? ""} onChange={event => update({ overlay: event.target.value })} />
      </label>
      <label className="devops-profile-tunnel-toggle">
        <input type="checkbox" checked={!!profile.tunnel}
          onChange={event => update({ tunnel: event.target.checked ? { ...defaultTunnel } : undefined })} />
        {ru ? "SSH-туннель" : "SSH tunnel"}
      </label>
      {profile.tunnel && <div className="devops-profile-fields">
        <label>{ru ? "SSH-сервер" : "SSH server"}
          <input required value={profile.tunnel.destination} placeholder="user@bastion.example"
            onChange={event => update({ tunnel: { ...profile.tunnel!, destination: event.target.value.trim() } })} />
        </label>
        <label>{ru ? "Хост Kubernetes со стороны SSH-сервера" : "Kubernetes host from the SSH server"}
          <input required value={profile.tunnel.remoteHost}
            onChange={event => update({ tunnel: { ...profile.tunnel!, remoteHost: event.target.value.trim() } })} />
        </label>
        {([
          ["sshPort", ru ? "Порт SSH" : "SSH port"],
          ["localPort", ru ? "Локальный порт" : "Local port"],
          ["remotePort", ru ? "Порт Kubernetes" : "Kubernetes port"],
        ] as const).map(([field, label]) => <label key={field}>{label}
          <input required type="number" min={1} max={65535} value={profile.tunnel![field] || ""}
            onChange={event => update({ tunnel: { ...profile.tunnel!, [field]: Number(event.target.value) } })} />
        </label>)}
      </div>}
      {profile.tunnel && <p className="muted small">{ru
        ? "Для этого туннеля используйте kubeconfig с адресом API 127.0.0.1 и указанным локальным портом."
        : "Use a kubeconfig whose API address is 127.0.0.1 and the selected local port."}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="modal-actions">
        {existing && <button type="button" disabled={pending} className="devops-profile-remove"
          onClick={() => void run(() => onRemove(environment.id))}>{ru ? "Удалить профиль" : "Remove profile"}</button>}
        <button type="button" onClick={onClose}>{ru ? "Отмена" : "Cancel"}</button>
        <button className="primary" type="submit" disabled={pending}>{ru ? "Сохранить" : "Save"}</button>
      </div>
    </form>
  </dialog>;
}
