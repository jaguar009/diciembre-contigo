const iterations = 420_000;
const accessStorage = "diciembre-contigo-2026/candado";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decode64(value) {
  const decoded = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
}

function encode64(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function getGiftPacket() {
  const packetUrl = new URL("./assets/cartas.json", import.meta.url);
  packetUrl.search = new URL(import.meta.url).search;
  const response = await fetch(packetUrl, { cache: "no-store", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("No se encontró el sobre.");
  return response.json();
}

async function decryptGift(packet, keyBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode64(packet.iv) },
    key,
    decode64(packet.data),
  );
  const content = JSON.parse(decoder.decode(plain));
  if (!Array.isArray(content.cards) || content.cards.length !== 24) throw new Error("Sobre incompleto.");
  return content;
}

export async function restoreGift(packet) {
  try {
    const saved = JSON.parse(localStorage.getItem(accessStorage));
    if (saved?.salt === packet.salt && typeof saved.key === "string") {
      return await decryptGift(packet, decode64(saved.key));
    }
  } catch {
    // Un navegador con almacenamiento bloqueado aún puede abrir el regalo.
  }
}

export async function unlockGift(packet, token, date) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(`${token}:${date}`), "PBKDF2", false, ["deriveBits"]);
  const key = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: decode64(packet.salt), iterations, hash: "SHA-256" },
    secret,
    256,
  ));
  let gift;
  try {
    gift = await decryptGift(packet, key);
  } catch (error) {
    if (error.name === "OperationError") return null;
    throw error;
  }
  try {
    // Guarda la llave derivada para este sobre, nunca la fecha que escribió.
    localStorage.setItem(accessStorage, JSON.stringify({ salt: packet.salt, key: encode64(key) }));
  } catch {
    // Si el almacenamiento no está disponible, pedirá la fecha en otra visita.
  }
  return gift;
}
