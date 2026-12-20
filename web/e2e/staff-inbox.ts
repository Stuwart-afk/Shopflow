import { createServer } from "node:net";
// Loopback-only SMTP sink. Never relays mail or writes invitation codes to disk.
export async function inbox() {
  const messages: string[] = [];
  const server = createServer((socket) => {
    socket.on("error", () => socket.destroy());
    socket.setEncoding("utf8");
    socket.write("220 localhost ready\r\n");
    let input = "",
      data = false,
      body = "";
    socket.on("data", (chunk) => {
      input += chunk;
      while (input.includes("\r\n")) {
        const pos = input.indexOf("\r\n"),
          line = input.slice(0, pos);
        input = input.slice(pos + 2);
        if (data) {
          if (line !== ".") {
            body += line + "\n";
            continue;
          }
          messages.push(body);
          body = "";
          data = false;
        } else if (line === "DATA") {
          data = true;
          socket.write("354 send message\r\n");
          continue;
        } else if (line === "QUIT") {
          socket.end("221 bye\r\n");
          return;
        }
        socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(34719, "127.0.0.1", resolve);
  });
  return {
    close: () => server.close(),
    code: (email: string) =>
      messages
        .findLast((m) => m.includes(email))
        ?.match(/\b[A-F0-9]{16}\b/)?.[0],
  };
}
