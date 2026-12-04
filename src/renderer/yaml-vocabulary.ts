import { infrastructureProfile } from "../shared/infrastructure";

// Key contexts that should work immediately while the schema server starts.
export function yamlVocabulary(
  file: string,
  text: string,
  offset: number,
  before: string,
) {
  const key = /^( *)(?:- )?([\w-]*)$/.exec(before);
  if (!key) return;
  const lines = text.slice(0, offset - before.length).split(/\r?\n/);
  const parents: string[] = [];
  let indent = key[1].length,
    start = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^---(?:\s|$)/.test(lines[i])) {
      start = i + 1;
      break;
    }
    if (indent === 0) continue;
    const m = /^( *)(?:- )?([\w.-]+):\s*(?:#.*)?$/.exec(lines[i]);
    if (m && m[1].length < indent) {
      parents.unshift(m[2]);
      indent = m[1].length;
    }
  }
  const doc = lines.slice(start).join("\n");
  const section = parents.join("."),
    profile =
      infrastructureProfile(file, doc) || infrastructureProfile(file, text);
  if (
    profile === "kubernetes" ||
    (!profile && !section && /^apiV/i.test(key[2]))
  ) {
    if (!section) return ["apiVersion kind metadata", "Kubernetes"];
    if (section === "metadata")
      return [
        "name namespace labels annotations generateName finalizers",
        "Kubernetes",
      ];
    if (section.endsWith(".containers"))
      return [
        "name image imagePullPolicy ports env envFrom volumeMounts command args resources readinessProbe livenessProbe startupProbe securityContext",
        "Kubernetes",
      ];
  }
  if (profile === "compose") {
    if (!section)
      return [
        "name services networks volumes configs secrets include",
        "Docker Compose",
      ];
    if (/^services\.[^.]+$/.test(section))
      return [
        "image build ports volumes environment env_file depends_on networks command entrypoint restart deploy healthcheck labels secrets profiles",
        "Docker Compose",
      ];
  }
  if (
    /(?:^|[\\/])envoy(?:[.-][\w-]+)?\.ya?ml$/i.test(file) ||
    /^static_resources:/m.test(doc)
  ) {
    const fields: Record<string, string> = {
      "": "static_resources dynamic_resources admin node layered_runtime",
      static_resources: "listeners clusters secrets",
      "static_resources.listeners":
        "name address filter_chains listener_filters",
      "static_resources.clusters":
        "name type connect_timeout lb_policy load_assignment transport_socket",
      admin: "address access_log_path",
      node: "id cluster metadata",
    };
    if (fields[section]) return [fields[section], "Envoy"];
    if (section.endsWith(".socket_address"))
      return ["protocol address port_value named_port resolver_name ipv4_compat", "Envoy"];
    if (section.endsWith(".pipe"))
      return ["path mode", "Envoy"];
    if (section.endsWith(".address"))
      return ["socket_address pipe envoy_internal_address", "Envoy"];
  }
}
