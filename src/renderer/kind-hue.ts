const hues: Record<string, number> = {
  pod: 190,
  container: 180,
  service: 253,
  deployment: 215,
  statefulset: 295,
  daemonset: 322,
  replicaset: 204,
  job: 39,
  cronjob: 60,
  configmap: 145,
  secret: 350,
  ingress: 26,
  gateway: 18,
  network: 270,
  networkpolicy: 275,
  persistentvolume: 82,
  persistentvolumeclaim: 100,
  namespace: 240,
  listener: 30,
  cluster: 235,
};
export function kindHue(kind: string) {
  const name = kind.toLowerCase();
  if (Object.hasOwn(hues, name)) return hues[name];
  let hash = 0;
  for (const letter of name)
    hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return hash % 360;
}
