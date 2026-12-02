export function diagnosticHint(message: string): string | undefined {
  if (
    /No module named|could not be resolved|reportMissingImports|no required module provides package|package .* does not exist|CS0246|CS0234|cannot find module/i.test(
      message,
    )
  )
    return "missingPackage";
  if (
    /uninitiali[sz]ed|uninitialized|garbage value|indeterminate value|C4700/i.test(
      message,
    )
  )
    return "uninitialized";
  if (
    /multiple definition.*main|duplicate symbol.*main|already defined.*main|LNK2005.*main/i.test(
      message,
    )
  )
    return "duplicateMain";
  if (/No such file|file not found|cannot open include/i.test(message))
    return "missingHeader";
  if (
    /undefined reference|undefined symbol|unresolved external|LNK2019|LNK2001/i.test(
      message,
    )
  )
    return "linker";
  if (/not declared|undeclared identifier|unknown type/i.test(message))
    return "declaration";
  if (
    /CMAKE_.*COMPILER|compiler.*not found|not able to compile|No CMAKE/i.test(
      message,
    )
  )
    return "compiler";
  return undefined;
}
