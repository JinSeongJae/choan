import { config } from "./config";
import { createApp } from "./app";

const app = createApp();
app.listen(config.port, "127.0.0.1", () => {
  console.log(
    `서버: http://127.0.0.1:${config.port}  (공급자 ${config.provider}, 판정 ${config.models.judge}, 연기 ${config.models.actor})`,
  );
});
