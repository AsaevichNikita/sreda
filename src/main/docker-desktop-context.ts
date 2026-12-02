import {execFile} from "node:child_process";
import os from "node:os";

function desktopEndpoint(host:string) {
  return /^npipe:.*\/dockerDesktopLinuxEngine$/i.test(host) ||
    /^unix:\/\/\/.*\/\.docker\/(?:desktop|run)\/docker\.sock$/.test(host);
}
let cached:{expires:number;value:Promise<boolean>}|undefined;
export function usesDockerDesktop() {
  if (process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT)
    return Promise.resolve(desktopEndpoint(process.env.DOCKER_HOST));
  if (cached && Date.now()<cached.expires) return cached.value;
  const value=new Promise<boolean>(resolve=>execFile("docker",["context","inspect","--format","{{.Endpoints.docker.Host}}"],
    {cwd:os.homedir(),windowsHide:true,timeout:2000,maxBuffer:4096},(error,out)=>resolve(!error && desktopEndpoint(out.trim()))));
  cached={value,expires:Date.now()+5000};
  return value;
}
