import fs from "node:fs/promises";
import path from "node:path";

export const layout = `ENTRY(_start)
PHDRS {
  code PT_LOAD FLAGS(5);
  vars PT_LOAD FLAGS(6);
}
MEMORY {
  ROM (rx) : ORIGIN = 0x401000, LENGTH = 64K
  RAM (rw) : ORIGIN = 0x420000, LENGTH = 64K
}
SECTIONS {
  .text : { *(.text*) *(.rodata*) } > ROM :code
  .data : { *(.data*) *(.bss*) } > RAM :vars
  /DISCARD/ : { *(.comment) *(.note*) *(.eh_frame*) }
}
`;
// The bundled cross compiler needs no Linux SDK to build this console program.
const native = `volatile int base = 40;
int read_base(void) { return base; }
`;
const calculator = `extern "C" int read_base(void);
template<int Adjustment> int adjusted(int value) { return value + Adjustment; }
extern "C" int answer(void) { return adjusted<2>(read_base()); }
`;
const entry = `.text
.global _start
_start:
  call answer
  cmp $42, %eax
  jne failed
  mov $1, %eax
  mov $1, %edi
  lea result(%rip), %rsi
  mov $7, %edx
  syscall
  xor %edi, %edi
  jmp done
failed:
  mov $1, %edi
done:
  mov $60, %eax
  syscall
.section .rodata
result: .ascii "elf-42\\n"
`;
export interface ElfCase {id:string;code:string;from:string;bad:string;good?:string;fix?:string;insert?:boolean;siteLine?:number}
export async function elfProject(root:string) {
  const suffix = process.platform === "win32" ? ".exe" : "";
  const tool = (name:string) => process.platform === "win32" ? '"'+path.resolve(".tools/llvm/bin",name+suffix)+'"' : name;
  const ninja = [
    "rule cc","  command = "+tool("clang")+" --target=x86_64-linux-gnu -ffreestanding -fno-pic -fno-stack-protector -fno-asynchronous-unwind-tables -c $in -o $out",
    "rule link","  command = "+tool("ld.lld")+" --fatal-warnings --no-undefined-version -m elf_x86_64 -T config/layout.ld $in -o $out",
    "rule check","  command = "+(process.platform==="win32"?"wsl.exe -d Ubuntu --exec ./program":"./program"),
    "build hello.o: cc hello.c","build answer.o: cc answer.cpp","build start.o: cc start.S",
    "build program: link hello.o answer.o start.o | config/layout.ld",
    "build check: check program","default check","",
  ].join("\n");
  await fs.mkdir(path.join(root,"config"),{recursive:true});
  for (const [file,text] of Object.entries({"build.ninja":ninja,"hello.c":native,"answer.cpp":calculator,"start.S":entry,"config/layout.ld":layout}))
    await fs.writeFile(path.join(root,file),text);
}
export function modified(pair:[string,string]) {
  const [original,replacement] = pair;
  if (!layout.includes(original) || layout.indexOf(original)!==layout.lastIndexOf(original)) throw new Error("Ambiguous fixture: "+original);
  return layout.replace(original,()=>replacement);
}
