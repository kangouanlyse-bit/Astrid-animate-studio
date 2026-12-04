import { fal } from "@fal-ai/client";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const MODEL = "fal-ai/vidu/image-to-video";
const AMPLITUDES = ["auto", "small", "medium", "large"];

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  if (!process.env.FAL_KEY)
    return json({ error: "Le moteur vidéo n’est pas connecté : FAL_KEY doit être configurée côté Netlify." }, 503);

  fal.config({ credentials: process.env.FAL_KEY });

  let body;
  try { body = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  try {
    // Étape 2 : le navigateur demande où en est la génération
    if (body.action === "status") {
      const { requestId } = body;
      if (typeof requestId !== "string" || requestId.length > 100) return json({ error: "Identifiant invalide." }, 400);
      const status = await fal.queue.status(MODEL, { requestId, logs: false });
      if (status.status === "COMPLETED") {
        const result = await fal.queue.result(MODEL, { requestId });
        const videoUrl = result?.data?.video?.url;
        if (!videoUrl) return json({ error: "Le service n’a pas renvoyé de vidéo." }, 502);
        return json({ state: "done", videoUrl });
      }
      return json({ state: status.status === "IN_QUEUE" ? "queued" : "running", position: status.queue_position ?? null });
    }

    // Étape 1 : envoi de l’image et de la description
    const { image, prompt, amplitude } = body;
    if (typeof image !== "string" || !image.startsWith("data:image/")) return json({ error: "Image invalide." }, 400);
    if (image.length > 12_000_000) return json({ error: "Image trop volumineuse." }, 413);
    if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 1500)
      return json({ error: "Description invalide (3 à 1500 caractères)." }, 400);

    const { request_id } = await fal.queue.submit(MODEL, {
      input: {
        image_url: image,
        prompt: prompt.trim(),
        movement_amplitude: AMPLITUDES.includes(amplitude) ? amplitude : "auto",
      },
    });
    return json({ requestId: request_id });
  } catch (e) {
    return json({ error: e?.message || "Erreur de génération." }, 502);
  }
};
