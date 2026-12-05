import type { Vocabulary } from "./editor-vocabulary";

type Settings = Record<string, string>;
type Sections = Record<string, Settings>;
const grafana: Sections = {
  paths: { data: "", logs: "", plugins: "", provisioning: "" },
  server: {
    protocol: "http https h2 socket socket_h2", min_tls_version: "TLS1.2 TLS1.3",
    http_addr: "", http_port: "", domain: "", root_url: "", serve_from_sub_path: "true false", cert_file: "", cert_key: "",
  },
  database: { type: "sqlite3 mysql postgres", host: "", name: "", user: "", password: "", path: "", url: "" },
  security: {
    admin_user: "", admin_password: "", disable_gravatar: "true false",
    cookie_secure: "true false", cookie_samesite: "lax strict none disabled", allow_embedding: "true false",
  },
  "auth.anonymous": { enabled: "true false", org_name: "", org_role: "Viewer Editor Admin" },
  smtp: { enabled: "true false", host: "", user: "", password: "", from_address: "", from_name: "" },
  log: { mode: "console file syslog", level: "debug info warn error critical" },
};
const ansible: Sections = {
  defaults: {
    inventory: "", remote_user: "", remote_port: "", private_key_file: "", roles_path: "", collections_path: "",
    host_key_checking: "true false", interpreter_python: "auto auto_silent", forks: "", timeout: "", stdout_callback: "",
    callbacks_enabled: "", retry_files_enabled: "true false", gathering: "implicit explicit smart",
  },
  inventory: { enable_plugins: "", unparsed_is_failed: "true false", any_unparsed_is_failed: "true false" },
  privilege_escalation: { become: "true false", become_user: "", become_method: "sudo su runas", become_ask_pass: "true false" },
  ssh_connection: { pipelining: "true false", ssh_args: "", ssh_common_args: "", control_path: "", retries: "" },
};
const inventory: Settings = {
  ansible_host: "", ansible_port: "", ansible_user: "", ansible_password: "",
  ansible_connection: "local ssh paramiko winrm psrp", ansible_python_interpreter: "auto auto_silent",
  ansible_shell_type: "sh powershell cmd", ansible_shell_executable: "",
  ansible_become: "true false", ansible_become_user: "", ansible_become_method: "sudo su runas",
  ansible_ssh_private_key_file: "", ansible_ssh_common_args: "",
};
const git: Sections = {
  user: { name: "", email: "", signingkey: "" },
  core: { editor: "", autocrlf: "true false input", ignorecase: "true false", filemode: "true false", excludesfile: "" },
  pull: { rebase: "true false merges interactive", ff: "true false only", twohead: "", octopus: "" },
  push: { default: "simple matching current upstream nothing", autoSetupRemote: "true false", followTags: "true false" },
  fetch: { prune: "true false", pruneTags: "true false" },
  branch: { autoSetupMerge: "true false always inherit simple", autoSetupRebase: "never local remote always", remote: "", merge: "", rebase: "true false merges interactive" },
  remote: { url: "", fetch: "", pushurl: "", push: "", mirror: "true false" },
  init: { defaultBranch: "" }, commit: { gpgsign: "true false", template: "" },
  merge: { ff: "true false only", conflictstyle: "merge diff3 zdiff3" }, alias: {}, include: { path: "" },
};
const python: Sections = {
  "build-system": { requires: "", "build-backend": "", "backend-path": "" },
  project: { name: "", version: "", description: "", readme: "", "requires-python": "", license: "", "license-files": "",
    authors: "", maintainers: "", keywords: "", classifiers: "", dependencies: "", dynamic: "" },
  "project.urls": {}, "project.scripts": {}, "project.gui-scripts": {}, "project.optional-dependencies": {},
  "tool.ruff": { "line-length": "", "target-version": "py37 py38 py39 py310 py311 py312 py313 py314", exclude: "" },
  "tool.ruff.lint": { select: "", ignore: "", extend: "" },
  "tool.pytest.ini_options": { addopts: "", testpaths: "", markers: "", minversion: "" },
  "tool.black": { "line-length": "", "target-version": "", exclude: "" },
};
const stylua: Settings = {
  indent_type: "Tabs Spaces", indent_width: "", column_width: "", line_endings: "Unix Windows",
  quote_style: "AutoPreferDouble AutoPreferSingle ForceDouble ForceSingle",
  call_parentheses: "Always NoSingleString NoSingleTable None Input", collapse_simple_statement: "Never FunctionOnly ConditionalOnly Always",
  syntax: "All Lua51 Lua52 Lua53 Lua54 LuaJIT Luau", space_after_function_names: "Never Definitions Calls Always", "sort_requires": "",
};
const shfmt: Settings = {
  shell_variant: "bash posix mksh bats", binary_next_line: "true false", switch_case_indent: "true false",
  space_redirects: "true false", keep_padding: "true false", function_next_line: "true false",
};
const systemd: Sections = {
  Unit: { Description: "", Documentation: "", After: "", Before: "", Wants: "", Requires: "", Conflicts: "" },
  Service: { Type: "simple exec forking oneshot dbus notify notify-reload idle", ExecStart: "", ExecStartPre: "", ExecStartPost: "",
    ExecStop: "", ExecReload: "", User: "", Group: "", Environment: "", EnvironmentFile: "", WorkingDirectory: "",
    Restart: "no on-success on-failure on-abnormal on-watchdog on-abort always", RestartSec: "", RemainAfterExit: "yes no" },
  Timer: { OnCalendar: "", OnBootSec: "", OnUnitActiveSec: "", Persistent: "yes no", AccuracySec: "", Unit: "" },
  Socket: { ListenStream: "", ListenDatagram: "", ListenSequentialPacket: "", Accept: "yes no", Service: "", SocketMode: "" },
  Mount: { What: "", Where: "", Type: "", Options: "", TimeoutSec: "" },
  Path: { PathExists: "", PathExistsGlob: "", PathChanged: "", PathModified: "", DirectoryNotEmpty: "", Unit: "" },
  Install: { WantedBy: "", RequiredBy: "", Also: "", Alias: "", DefaultInstance: "" },
};
const unitType: Record<string, string> = { service: "Service", timer: "Timer", socket: "Socket", mount: "Mount", path: "Path", target: "" };
const nginx: Record<string, string> = {
  "": "user worker_processes pid error_log events http stream include", events: "worker_connections multi_accept use",
  http: "server upstream map include log_format access_log sendfile keepalive_timeout gzip client_max_body_size",
  server: "listen server_name location include root index return error_page ssl_certificate ssl_certificate_key access_log client_max_body_size",
  location: "proxy_pass proxy_set_header try_files root alias index return rewrite include internal add_header",
  upstream: "server keepalive zone least_conn ip_hash hash", stream: "server upstream include log_format access_log",
};
const terraform: Record<string, string> = {
  "": "terraform provider resource data variable output module locals import moved removed check ephemeral",
  terraform: "required_version required_providers backend cloud experiments", variable: "type default description sensitive nullable validation ephemeral",
  output: "value description sensitive depends_on precondition ephemeral", resource: "count for_each depends_on provider lifecycle provisioner connection",
  data: "count for_each depends_on provider lifecycle", module: "source version count for_each providers depends_on",
  lifecycle: "create_before_destroy prevent_destroy ignore_changes replace_triggered_by precondition postcondition",
};
const packer: Record<string, string> = {
  "": "packer source build variable locals local data", packer: "required_version required_plugins", build: "name sources source provisioner post-processor post-processors",
  variable: "type default description sensitive validation", local: "expression sensitive",
};

function nginxFile(file: string) {
  return /(?:^|[\\/])nginx\.conf$/i.test(file) || /[\\/]nginx[\\/].+\.conf$/i.test(file);
}

function blockAt(text: string): string | undefined {
  const blocks: string[] = [];
  let head = "", first = true;
  const tokens = /\/\*[\s\S]*?(?:\*\/|$)|(?:\/\/|#)[^\r\n]*|"(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)|[a-z_]\w*(?:-\w+)*|[{};=\r\n]/gi;
  for (const [token] of text.matchAll(tokens)) {
    if (token.startsWith("/*") && !token.endsWith("*/")) return;
    if (token === "{") blocks.push(head || "\0");
    else if (token === "}") blocks.pop();
    if (/^[{};\r\n]$/.test(token)) {
      head = "";
      first = true;
    } else if (token === "=") head = "";
    else if (first && /^[a-z_]/i.test(token)) {
      head = token;
      first = false;
    }
  }
  return blocks.at(-1) ?? "";
}

const fileName = (file: string) => file.split(/[\\/]/).at(-1)?.toLowerCase() ?? "";
function sectionAt(text: string) {
  return [...text.matchAll(/^\s*\[([^\]\r\n]+)\][ \t]*(?:[;#].*)?$/gm)].at(-1)?.[1];
}
function values(names: string, prefix: string, source: string, insert?: Vocabulary["insert"]): Vocabulary {
  return { names: names.split(/ +/).filter(Boolean), prefix, source, insert };
}
function fileSettings(name: string, file: string, text: string) {
  if (name === "grafana.ini" || name.endsWith(".ini") && /^\[server\]/m.test(text) && /^\[auth\.anonymous\]/m.test(text))
    return { sections: grafana, source: "Grafana" };
  if (name === "ansible.cfg") return { sections: ansible, source: "Ansible" };
  if (name === ".gitconfig" || name === "config" && /[\\/]\.git[\\/]/.test(file)) return { sections: git, source: "Git" };
  if (name === "pyproject.toml") return { sections: python, source: "Python project" };
  if (/^\.?stylua\.toml$/.test(name)) return { sections: { "": stylua, sort_requires: { enabled: "true false" } }, source: "StyLua" };
  if (name === ".shellcheckrc") return { sections: { "": { disable: "", enable: "", shell: "sh bash dash ksh busybox", "external-sources": "true false", "source-path": "" } }, source: "ShellCheck" };
  const suffix = name.split(".").at(-1)!;
  if (name.includes(".") && Object.hasOwn(unitType, suffix)) {
    const type = unitType[suffix];
    return { sections: { Unit: systemd.Unit, ...(type ? { [type]: systemd[type] } : {}), Install: systemd.Install }, source: "systemd" };
  }
}

export function configTextVocabulary(file: string, before: string, after: string, text: string, offset: number): Vocabulary | undefined {
  const name = fileName(file), preceding = text.slice(0, offset - before.length), section = sectionAt(preceding) ?? "";
  if (/^\s*[;#]/.test(before)) return;
  const nginxConfig = nginxFile(file), packerConfig = name.endsWith(".pkr.hcl"), terraformConfig = name.endsWith(".tf");
  if (nginxConfig || packerConfig || terraformConfig) {
    const match = /^\s*([\w-]*)$/.exec(before), block = blockAt(preceding);
    const sections = nginxConfig ? nginx : packerConfig ? packer : terraform;
    const names = block !== undefined && Object.hasOwn(sections, block) && sections[block];
    if (names && match) return values(names, match[1], nginxConfig ? "NGINX" : packerConfig ? "Packer" : "Terraform",
      name => name + (/^[\w-]*\s*\S/.test(after) ? "" : " "));
    return;
  }
  const known = fileSettings(name, file, text);
  const sectionName = known?.source === "Git" ? section.split(/[ \t]/, 1)[0].toLowerCase() : section;
  const header = /^\s*\[([\w.*-]*)$/.exec(before);
  if (known && header) return values(Object.keys(known.sections).filter(Boolean).join(" "), header[1], known.source,
    n => n + (/^[\w.*-]*\s*\]/.test(after) ? "" : "]"));
  const isInventory = /^(inventory|hosts)(?:[.-][\w.-]+)?\.ini$/.test(name) ||
    name.endsWith(".ini") && /\bansible_\w+\s*=|^\[[\w.-]+:(?:vars|children)\]/m.test(text);
  const isShfmt = name === ".editorconfig" && /\.(?:sh|bash|bats)\b/.test(section);
  if (isInventory && /:children$/i.test(section)) return;
  const settings = isInventory ? inventory : isShfmt ? shfmt
    : known && Object.hasOwn(known.sections, sectionName) ? known.sections[sectionName] : undefined;
  const source = isInventory ? "Ansible inventory" : isShfmt ? "shfmt" : known?.source;
  const assignment = /(?:^|\s)([\w.-]+)\s*=\s*(["']?)([\w.-]*)$/.exec(before);
  if (assignment) {
    const [, setting, quote, prefix] = assignment;
    const choices = settings && Object.hasOwn(settings, setting) && settings[setting];
    if (!choices || !source) return;
    return values(choices, prefix, source, n => n + (quote && !/^[\w.-]*["']/.test(after) ? quote : ""));
  }
  const match = (isInventory && !section.endsWith(":vars")
    ? /^\s*\S+\s+(?:[\w.-]+=(?:"[^"]*"|'[^']*'|\S+)\s+)*([\w.-]*)$/
    : /^\s*([\w.-]*)$/).exec(before);
  if (!match) return;
  const hasEqual = /^[\w.-]*\s*=/.test(after);
  if (settings && source) return values(Object.keys(settings).join(" "), match[1], source,
    n => hasEqual ? n : n + (isInventory || source === "systemd" ? "=" : " = "));

  // Generic files have no prescribed vocabulary. Complete keys already used
  // in the same section and offer reusable key/value snippets in a settings block.
  if (/\.ini$/.test(name) && section) {
    const block = preceding.slice(preceding.lastIndexOf("[") + 1);
    const keys = [...block.matchAll(/^\s*([\w.-]+)\s*=/gm)].map(item => item[1]);
    if (section === "settings") keys.push("timeout");
    return values([...new Set(keys)].join(" "), match[1], "INI · Key/value entry",
      n => n + (hasEqual ? "" : " = "));
  }
  if (/\.conf$/.test(name) && /(?:^|\n)settings\s*\{[^}]*$/.test(preceding))
    return values("timeout", match[1], "Configuration · Key/value entry", n => n + (hasEqual ? "" : " = "));
}

export function usesStructuredSuggestions(file: string, language: string, text: string) {
  const name = fileName(file);
  return /\.(?:ini|cfg|toml|conf|properties|json|xml|props|targets|csproj|psd1|tf|pkr\.hcl)$/i.test(name)
    || ["yaml", "jenkins", "logstash", "alloy", "helm"].includes(language)
    || [".editorconfig", ".gitconfig", ".shellcheckrc", "go.mod", "build.ninja", "cmakelists.txt"].includes(name)
    || !!fileSettings(name, file, text);
}
