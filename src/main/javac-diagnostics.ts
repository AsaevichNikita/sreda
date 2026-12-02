// Maven Compiler Plugin can omit the -Xlint key returned by the javac CLI.
// Match the native diagnostic text only inside a Maven compiler warning.
const mavenWarnings: [string, RegExp][] = [
  ["cast", /^redundant cast to \S/],
  ["dep-ann", /^deprecated item is not annotated with @Deprecated$/],
  ["deprecation", /\bhas been deprecated$/],
  ["divzero", /^division by zero$/],
  ["empty", /^empty statement after if$/],
  ["fallthrough", /^possible fall-through into case$/],
  ["finally", /^finally clause cannot complete normally$/],
  [
    "lossy-conversions",
    /^implicit cast from .+ to .+ in compound assignment is possibly lossy$/,
  ],
  ["rawtypes", /^found raw type:\s+\S/],
  ["removal", /\bhas been deprecated and marked for removal$/],
  ["serial", /^serializable class .+ has no definition of serialVersionUID$/],
  [
    "static",
    /^static (?:variable|method) should be qualified by type name, .+, instead of by an expression$/,
  ],
  [
    "strictfp",
    /^as of release \d+, all floating-point expressions are evaluated strictly and 'strictfp' is not required$/,
  ],
  [
    "synchronization",
    /^attempt to synchronize on an instance of a value-based class$/,
  ],
  ["text-blocks", /^trailing white space will be removed$/],
  [
    "this-escape",
    /^possible 'this' escape before subclass is fully initialized$/,
  ],
  ["try", /^explicit call to close\(\) on an auto-closeable resource$/],
  ["unchecked", /^unchecked (?:cast|conversion|method invocation:.*)$/],
  [
    "varargs",
    /^Varargs method could cause heap pollution from non-reifiable varargs parameter \S/,
  ],
];

export function javaWarningCode(message: string, fromMaven: boolean) {
  const key = /^\[([a-z][a-z-]*)\]\s/.exec(message)?.[1];
  if (key || !fromMaven) return key;
  return mavenWarnings.find(([, pattern]) => pattern.test(message))?.[0];
}
