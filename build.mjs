// Builds the frontend into the integration: node build.mjs
import { build } from "esbuild";
import { copyFileSync, rmSync, mkdirSync, readFileSync, writeFileSync, cpSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const out = "custom_components/roost_atelier/frontend";
const version = JSON.parse(readFileSync("custom_components/roost_atelier/manifest.json")).version;
// the build mark comes from the source itself, so the same source always gives the same files
const mark = createHash("sha1"); for (const f of readdirSync("src", { recursive: true }).map(String).sort()) { if (/\.(js|css|json)$/.test(f)) mark.update(f.replace(/\\/g, "/")).update(readFileSync(`src/${f}`)); }
const stamp = mark.digest("hex").slice(0, 8);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const res = await build({
  entryPoints: { "roost-atelier": "src/main.js", "chunks/bake-worker": "src/bake/worker.js", "chunks/detect-worker": "src/ai/detect-worker.js" }, bundle: true, splitting: true, format: "esm", outdir: out,
  chunkNames: "chunks/[name]-[hash]", minify: !process.env.DEV, sourcemap: !!process.env.DEV, target: "es2022", legalComments: "none", metafile: true,
  alias: { postprocessing: "./build/pp-stub.js" }, define: { __VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify(stamp) }, logLevel: "warning",
});
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", `${out}/chunks/pdf.worker.min.mjs`);
// sky panoramas for photo mode (CC0, Poly Haven)
cpSync("assets/env", `${out}/env`, { recursive: true });
// real scanned trees and pot plants (CC0, Poly Haven), loaded only when shown
cpSync("assets/models", `${out}/models`, { recursive: true });
// the local AI denoiser's trained weights (Apache-2.0, Intel Open Image Denoise)
cpSync("assets/ai", `${out}/ai`, { recursive: true });
// the runtime that runs the local photo reader (its trained model is downloaded by the browser on first use)
mkdirSync(`${out}/ai/ort`, { recursive: true });
for (const f of ["ort-wasm-simd-threaded.jsep.wasm", "ort-wasm-simd-threaded.jsep.mjs"]) copyFileSync(`node_modules/@huggingface/transformers/dist/${f}`, `${out}/ai/ort/${f}`);
// credit the open-source parts bundled inside
const deps = ["three", "n8ao", "three-gpu-pathtracer", "three-mesh-bvh", "pdfjs-dist", "dxf-parser", "oidn-web", "@huggingface/transformers", "onnxruntime-web"];
let notice = "Roost Atelier bundles these open-source libraries. Their licences follow.\n\n";
for (const d of deps) {
  const pkg = JSON.parse(readFileSync(`node_modules/${d}/package.json`));
  const lic = ["LICENSE", "LICENSE.md", "LICENSE.txt", "license"].map((f) => `node_modules/${d}/${f}`).find((f) => { try { readFileSync(f); return true; } catch { return false; } });
  notice += `==== ${d} ${pkg.version} (${pkg.license}) ====\n${lic ? readFileSync(lic, "utf8") : pkg.license}\n\n`;
}
notice += "==== AI denoiser weights (ai/*.tza) ====\nIntel Open Image Denoise trained weights, https://github.com/RenderKit/oidn-weights, Copyright Intel Corporation, Apache License 2.0.\n\n";
notice += "==== Photo reader model (downloaded on first use, not bundled) ====\nOWL-ViT base patch32 by Google Research, https://huggingface.co/google/owlvit-base-patch32, Apache License 2.0; ONNX conversion https://huggingface.co/Xenova/owlvit-base-patch32.\n\n";
notice += "==== Sky panoramas (env/*.hdr) ====\nQuarry 01 (day), Venice Sunset (sunset) and Moonless Golf (night) by Poly Haven, https://polyhaven.com, released under CC0 (public domain).\n\n";
notice += "==== Plant and tree models (models/*.glb) ====\nTree Small 02, Island Tree 02, Potted Plant 01, Potted Plant 02, Potted Plant 04, Calathea Orbifolia 01 and Pachira Aquatica 01 by Poly Haven, https://polyhaven.com, released under CC0 (public domain). Made smaller for the web (fewer triangles, WebP textures).\n";
notice += "==== Furniture models from Amazon (models/abo_*.glb) ====\nSofa, corner sofa, bed, wardrobe, chest of drawers, bar stool, office chair and desk models (Amazon item ids B07QFP4ZN5, B07BWK59ND, B07B4ZM575, B07GFFPKFV, B075YZ16V7, B07TXPXV12, B082BLFMRC, B07B7DL32P) are from the Amazon Berkeley Objects dataset, https://amazon-berkeley-objects.s3.amazonaws.com/index.html, credit: Amazon.com, licensed under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Changes: fewer triangles, smaller JPEG textures, compressed geometry.\n\n";
notice += "==== Furniture models (models/*.glb) ====\nModern Arm Chair 01, Mid Century Lounge Chair, Dining Chair 02, Ottoman 01, Modern Coffee Table 01, Coffee Table Round 01, Side Table 01, Round Wooden Table 01, Wooden Table 02, Modern Wooden Cabinet, Wooden Display Shelves 01, Drawer Cabinet, Outdoor Table Chair Set 01, Sofa 02, Sofa 03, Arm Chair 01, Green Chair 01, Steel Frame Shelves 01, Classic Nightstand 01, Wall Clock, Ceramic Vase 01, 02 and 04, Brass Vase 03, Wooden Bowl 01, Food Pears Asian 01, Food Apple 01 and Wicker Basket 01 by Poly Haven, https://polyhaven.com, released under CC0 (public domain). Made smaller for the web (smaller JPEG textures, compressed geometry).\n";
writeFileSync(`${out}/THIRD-PARTY-LICENSES.txt`, notice);
const sizes = Object.entries(res.metafile.outputs).filter(([f]) => f.endsWith(".js")).map(([f, o]) => [f.replace(out + "/", ""), Math.round(o.bytes / 1024)]);
for (const [f, k] of sizes.sort((a, b) => b[1] - a[1])) console.log(`${String(k).padStart(6)} KB  ${f}`);
