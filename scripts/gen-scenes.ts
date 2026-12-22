// 상대 장면 그림 만들기 (Gemini 이미지 생성). 한 번 만든 그림은 건너뛰므로 다시 돌려도 이어서 만든다.
//   npx tsx scripts/gen-scenes.ts --out <폴더> [--only boss,mom] [--style 3d --ref <그림체 참고 그림>] [--base-only]
//   --style 3d: 웹툰풍 대신 부드러운 3D 애니메이션풍. --ref: 그림체만 따라 할 참고 그림(사람·얼굴은 따라 하지 않음)
//   --base-only: 기본 장면 1장만 (그림체 시안용)
// 상대마다: 기본 장면 1장 → 표정 6장(기본 장면에서 표정만 바꿈) → 표정마다 말하는 입·눈 감은 그림 → 사람 없는 장면.
// 결과는 PNG 원본. 앱에 넣을 때는 scripts/pack-scenes.ps1로 줄여서 public/scenes/에 넣는다.

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

const arg = (name: string, def = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : def;
};
const OUT = arg("out");
if (!OUT) throw new Error("--out 폴더를 주세요");
const ONLY = arg("only").split(",").filter(Boolean);

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = "gemini-2.5-flash-image";

const STYLE_3D =
  "Stylized 3D animated film look: soft rounded features, slightly large expressive eyes, smooth skin shading, " +
  "soft diffuse studio lighting, gentle warm colors, subtle knit and fabric texture, clean simple background details. " +
  "Stylized but age must read clearly: keep wrinkles, smile lines and other age details sculpted into the face, so older people do not look young. " +
  "Wide 16:9 scene. The person is centered, seen from the chest up, facing the viewer directly at eye level, " +
  "head in the upper-middle of the frame. No text, no watermark, no speech bubbles.";
const REF = arg("ref");
const BASE_ONLY = process.argv.includes("--base-only");
const WEBTOON =
  "Korean webtoon style illustration, clean confident line art, soft cel shading, warm natural colors, realistic proportions. " +
  "Wide 16:9 scene. The person is centered, seen from the chest up, facing the viewer directly at eye level, " +
  "head in the upper-middle of the frame. No text, no watermark, no speech bubbles.";
const STYLE = arg("style") === "3d" ? STYLE_3D : WEBTOON;

export const CHARACTERS: Record<string, string> = {
  boss:
    "A Korean male team manager in his mid 40s: short neat black hair, thin rectangular glasses, navy suit, white shirt, dark red tie. " +
    "He sits behind a desk in a realistic modern Korean office meeting room: glass partition, window with city buildings, documents on the desk, warm natural light. " +
    "Calm, slightly guarded neutral expression, mouth closed.",
  mom:
    "A Korean mother in her early 60s who clearly looks her age: short permed graying hair, gentle round face with visible crow's feet, deep smile lines around the mouth, " +
    "a few forehead wrinkles, slightly fuller cheeks and soft under-eye bags, beige knit cardigan over a floral blouse. " +
    "She sits at a low table in a warm, lived-in Korean apartment living room: sofa, family photos on the wall, TV cabinet, a plate of cut fruit on the table, afternoon light from a balcony window. " +
    "Calm neutral expression, slightly reserved, mouth closed.",
  neighbor:
    "A Korean woman in her early 40s who lives upstairs: shoulder-length black hair loosely tied back, no makeup, gray zip-up hoodie over a t-shirt. " +
    "She stands in the open front door of her apartment in a realistic Korean apartment building hallway: metal door with a digital door lock, shoe cabinet and kids' shoes visible behind her, fluorescent hallway light. " +
    "Guarded neutral expression, mouth closed.",
  friend:
    "A Korean man in his early 30s, a college friend of ten years: short tousled black hair, casual navy hoodie. " +
    "He sits across a small wooden table in a cozy Korean cafe: two coffee cups on the table, warm pendant lights, plants and a counter softly blurred behind. " +
    "Slightly awkward neutral expression, mouth closed.",
  landlord:
    "A Korean man in his mid 60s, a landlord: short neatly combed gray hair, a few wrinkles, beige collared shirt under a dark green quilted vest. " +
    "He sits at a desk in a small Korean real estate agency office: property listings on the wall, documents and a calculator on the desk, window to the street. " +
    "Firm, businesslike neutral expression, mouth closed.",
  partner:
    "A Korean woman in her early 30s, the fiancee: shoulder-length wavy dark brown hair, soft natural makeup, cream knit sweater. " +
    "She sits across the table in a warm, softly lit Korean restaurant in the evening: a wedding planning notebook and two glasses on the table, warm bokeh lights behind. " +
    "Calm neutral expression with a hint of hesitation, mouth closed.",
  // 직접 넣은 상황용 공용 인물: 어디든 어울리는 수수한 실내 배경, 나이대 × 성별
  ...generic(),
};

function generic(): Record<string, string> {
  const ROOM =
    "Background: a quiet, softly lit indoor space with a warm beige wall, a window with soft daylight and a few softly blurred plants and shelves, so it could be a home, an office or a cafe.";
  const people: Record<string, string> = {
    "g-20s-f": "A Korean woman in her mid 20s: long straight black hair, light natural makeup, a pastel cardigan over a white t-shirt.",
    "g-20s-m": "A Korean man in his mid 20s: short two-block black haircut, a plain gray sweatshirt.",
    "g-30s-f": "A Korean woman in her mid 30s: chin-length bob, a navy blouse, small earrings.",
    "g-30s-m": "A Korean man in his mid 30s: short neat hair, a light blue oxford shirt with rolled sleeves.",
    "g-40s-f": "A Korean woman in her mid 40s: shoulder-length permed brown hair, a beige blouse and a thin knit cardigan.",
    "g-40s-m": "A Korean man in his mid 40s: short side-parted hair, a dark gray polo shirt, a slightly stern face.",
    "g-50s-f": "A Korean woman in her mid 50s: short permed dark brown hair, a burgundy knit top, a pearl necklace.",
    "g-50s-m": "A Korean man in his mid 50s: short graying hair, a navy windbreaker over a collared shirt.",
    "g-60s-f": "A Korean woman in her mid 60s: short gray permed hair, a mauve cardigan, gentle wrinkles.",
    "g-60s-m": "A Korean man in his mid 60s: short gray hair, a checked flannel shirt, deep smile lines.",
    "g-70s-f": "A Korean grandmother in her mid 70s: white permed hair, a warm floral knit vest, soft wrinkled face.",
    "g-70s-m": "A Korean grandfather in his mid 70s: thinning white hair, a brown cardigan over a shirt, wrinkled kind face.",
  };
  return Object.fromEntries(
    Object.entries(people).map(([id, who]) => [id, `${who} Seen from the chest up, sitting. ${ROOM} Calm neutral expression, mouth closed.`]),
  );
}

/** 기본 장면(neutral)에서 바꿀 표정. 앱의 Mood 이름과 같다 */
const EXPRESSIONS: Record<string, string> = {
  warming: "softening — a clear warm smile with the corners of the mouth turned up, relaxed lowered eyebrows (not raised or worried), gentle eyes.",
  yielding: "uneasy and conceding — troubled raised eyebrows, an awkward small smile, a bead of sweat on the temple.",
  annoyed: "irritated — furrowed eyebrows, narrowed eyes, a tight frown.",
  agreed: "genuinely pleased — a warm open smile showing teeth, smiling eyes.",
  broken: "hurt and sad — eyebrows drawn up in the middle, teary glistening eyes, a trembling frown.",
  tired: "weary and exasperated — heavy half-lidded eyes, lips pressed in a tired sigh.",
};
/** 눈 깜빡임 그림을 만들지 않는 표정 (웃는 눈은 이미 거의 감겨 있다) */
const NO_BLINK = new Set(["agreed"]);

const KEEP =
  "Keep everything else exactly identical: the same person, face shape, hair, clothes, pose, body position, camera angle, framing, " +
  "background, lighting and art style. Do not move, zoom or crop.";

let made = 0;
async function gen(parts: object[], file: string): Promise<void> {
  if (fs.existsSync(file)) return;
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await ai.models.generateContent({
        model: MODEL,
        contents: [{ role: "user", parts: parts as never }],
        config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } } as never,
      });
      const p = r.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data);
      if (!p?.inlineData?.data) throw new Error("그림이 없음: " + JSON.stringify(r).slice(0, 300));
      fs.writeFileSync(file, Buffer.from(p.inlineData.data, "base64"));
      made++;
      console.log(`  ${path.basename(path.dirname(file))}/${path.basename(file)} (${made}장째)`);
      return;
    } catch (e) {
      if (attempt >= 3) throw e;
      console.log(`  ${path.basename(file)} 다시 시도 ${attempt}: ${(e as Error).message.slice(0, 120)}`);
      await new Promise((r) => setTimeout(r, 4000 * attempt));
    }
  }
}
const img = (file: string) => ({ inlineData: { mimeType: "image/png", data: fs.readFileSync(file).toString("base64") } });

async function makeCharacter(id: string, desc: string): Promise<void> {
  const dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  console.log(`== ${id} 시작`);
  const base = path.join(dir, "neutral.png");
  const refNote =
    "Use the attached image ONLY as a reference for the art style: rendering, shading, lighting, color palette and level of stylization. " +
    "Do NOT copy that person, their face, facial expression, hair, clothes, pose or background. Draw the new person and scene described below.";
  await gen(REF ? [img(REF), { text: `${refNote} ${STYLE} ${desc}` }] : [{ text: `${STYLE} ${desc}` }], base);
  if (BASE_ONLY) return;

  for (const [expr, how] of Object.entries(EXPRESSIONS)) {
    await gen([img(base), { text: `Change ONLY the facial expression to: ${how} ${KEEP}` }], path.join(dir, `${expr}.png`));
  }
  for (const expr of ["neutral", ...Object.keys(EXPRESSIONS)]) {
    const src = path.join(dir, `${expr}.png`);
    await gen(
      [img(src), { text: `Change ONLY the mouth: open it slightly as if in the middle of saying a word. Keep the eyes and eyebrows exactly as they are. ${KEEP}` }],
      path.join(dir, `${expr}-talk.png`),
    );
    if (!NO_BLINK.has(expr)) {
      await gen(
        [img(src), { text: `Change ONLY the eyes: fully closed eyelids, as in the middle of a blink. Keep the mouth and eyebrows exactly as they are. ${KEEP}` }],
        path.join(dir, `${expr}-blink.png`),
      );
    }
  }
  await gen(
    [img(base), { text: "Remove the person completely and naturally fill in the background where they were. Keep the camera angle, framing, lighting, furniture and art style exactly identical." }],
    path.join(dir, "empty.png"),
  );
}

// 상대 여러 명을 동시에 만든다 (한 상대 안에서는 앞 그림을 바탕으로 다음 그림을 만드니 차례대로)
const PARALLEL = Number(arg("parallel", "3"));
const queue = Object.entries(CHARACTERS).filter(([id]) => !ONLY.length || ONLY.includes(id));
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await makeCharacter(next[0], next[1]);
      console.log(`== ${next[0]} 끝`);
    }
  }),
);
console.log(`끝: 새로 만든 그림 ${made}장, 약 $${(made * 0.039).toFixed(2)}`);
