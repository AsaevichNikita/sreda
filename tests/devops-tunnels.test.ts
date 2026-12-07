import assert from "node:assert/strict";
import test from "node:test";
import { tunnelArguments } from "../src/main/devops-tunnels";

const config = {
  destination: "deploy@bastion.example",
  sshPort: 22,
  localPort: 16443,
  remoteHost: "fd00::10",
  remotePort: 6443,
};

test("the SSH profile only creates a loopback local forward and keeps host-key verification", () => {
  const args = tunnelArguments(config);
  assert.equal(args[args.indexOf("-L") + 1], "127.0.0.1:16443:[fd00::10]:6443");
  assert.ok(args.includes("-N"));
  assert.ok(args.includes("StrictHostKeyChecking=yes"));
  assert.ok(!args.includes("-R") && !args.includes("-D"));
  assert.equal(args.at(-1), "deploy@bastion.example");
});

test("SSH destination, host and ports cannot inject options", () => {
  for (const invalid of [{ destination: "-F" }, { destination: "me@host -R" },
    { destination: "me@host\nuser" }, { remoteHost: "host:80/extra" }, { localPort: 65536 }]) {
    assert.throws(() => tunnelArguments({ ...config, ...invalid }), /DEVOPS_TUNNEL_INPUT/);
  }
});
