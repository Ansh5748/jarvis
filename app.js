// app.js (type=module)
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.156.0/build/three.module.js';
import { ARButton } from 'https://cdn.jsdelivr.net/npm/three@0.156.0/examples/jsm/webxr/ARButton.js';

// --- helper UI/debug ---
const debug = (t) => { const d = document.getElementById('debug'); d.innerText = t; console.log(t); };

// --- Canvas + Three.js scene (hologram)
const canvas = document.getElementById('holo-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, alpha:true, antialias:true });
renderer.setPixelRatio(window.devicePixelRatio || 1);
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth/innerHeight, 0.01, 1000);
camera.position.set(0, 0, 3);

// subtle ambient + point
scene.add(new THREE.AmbientLight(0x66eeff, 0.4));
const p = new THREE.PointLight(0x66eeff, 1.2, 10);
p.position.set(2,2,2);
scene.add(p);

// central "Ansh core" orb
const coreGeom = new THREE.SphereGeometry(0.35, 64, 64);
const coreMat = new THREE.MeshPhysicalMaterial({
  color: 0x004466,
  emissive: 0x0088aa,
  metalness: 0.2,
  roughness: 0.05,
  transparent: true,
  opacity: 0.9,
  clearcoat: 0.4
});
const core = new THREE.Mesh(coreGeom, coreMat);
scene.add(core);

// translucent ring layers
const rings = [];
for(let i=0;i<4;i++){
  const g = new THREE.RingGeometry(0.6 + i*0.18, 0.7 + i*0.18, 64);
  const m = new THREE.MeshBasicMaterial({ color:0x00f0ff, side:THREE.DoubleSide, transparent:true, opacity:0.08 + i*0.03 });
  const r = new THREE.Mesh(g, m);
  r.rotation.x = Math.PI/2;
  scene.add(r);
  rings.push(r);
}

// ephemeral data ribbons (thin torus)
const ribbons = new THREE.Group();
for(let i=0;i<10;i++){
  const tg = new THREE.TorusGeometry(0.95 + Math.random()*0.5, 0.004 + Math.random()*0.01, 8, 200);
  const tm = new THREE.MeshBasicMaterial({ color:0x00f0ff, transparent:true, opacity:0.06 + Math.random()*0.04 });
  const tmesh = new THREE.Mesh(tg, tm);
  tmesh.rotation.x = Math.random()*Math.PI;
  tmesh.rotation.y = Math.random()*Math.PI;
  ribbons.add(tmesh);
}
scene.add(ribbons);

// particle field
const pts = new THREE.BufferGeometry();
const COUNT = 800;
const pos = new Float32Array(COUNT*3);
for(let i=0;i<COUNT;i++){
  const r = 1.6 + Math.random()*3.0;
  const theta = Math.random()*Math.PI*2;
  const phi = Math.acos((Math.random()*2)-1);
  const x = r*Math.sin(phi)*Math.cos(theta);
  const y = r*Math.sin(phi)*Math.sin(theta);
  const z = r*Math.cos(phi);
  pos.set([x,y,z], i*3);
}
pts.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const particles = new THREE.Points(pts, new THREE.PointsMaterial({ size:0.012, color:0x66ffff, transparent:true, opacity:0.8 }));
scene.add(particles);

// optional WebXR AR button
const arButton = ARButton.createButton(renderer, { requiredFeatures: ['hit-test'] });
arButton.style.position = 'fixed';
arButton.style.right = '12px';
arButton.style.top = '12px';
arButton.style.zIndex = 999;
document.body.appendChild(arButton);

// resize
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
});

// hologram animation
let t = 0;
function renderLoop(){
  t += 0.01;
  core.rotation.y = t*0.6;
  ribbons.rotation.y = -t*0.05;
  particles.rotation.y = t*0.02;
  rings.forEach((r,i)=> r.rotation.z = t*(0.1 + i*0.02));
  // subtle breathing effect
  core.scale.setScalar(1 + 0.03*Math.sin(t*2));
  renderer.render(scene, camera);
  requestAnimationFrame(renderLoop);
}
renderLoop();

// --- face-api: prepare video for face auth (hidden thumbnail)
const video = document.getElementById('video');
video.style.opacity = 0.85;
video.style.width = '220px';
video.style.right = '14px';
video.style.bottom = '14px';
video.style.position = 'fixed';

// load face-api models when page loads
async function loadFaceModels(){
  try{
    debug('Loading face models...');
    await faceapi.nets.tinyFaceDetector.loadFromUri('models');
    await faceapi.nets.faceLandmark68Net.loadFromUri('models');
    await faceapi.nets.faceRecognitionNet.loadFromUri('models');
    debug('Face models loaded.');
  } catch(e){
    debug('Face model load failed: ' + e);
  }
}
loadFaceModels();

// start camera (for face auth)
async function startCamera(){
  try{
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    video.srcObject = s;
    await video.play();
  } catch(e){
    debug('Camera denied: ' + e);
  }
}
startCamera();

// --- Voice: continuous listening + TTS response (no buttons) ---
const synth = window.speechSynthesis;
let recog;
function speak(text){
  // play TTS and then resume listening
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1;
  u.pitch = 1;
  u.onend = () => {
    try { recog.start(); } catch(e){ debug('recog start error'); }
  };
  synth.speak(u);
}

// parse local commands
function parseLocalCommand(text){
  const s = text.toLowerCase();
  if (/\b(open|launch|start)\b.*\b(vs code|vscode|visual studio code|code)\b/.test(s)) return { action:'open_vscode', human:'open VS Code' };
  if (/\b(open|launch|start)\b.*\b(terminal|console|shell)\b/.test(s)) return { action:'open_terminal', human:'open terminal' };
  if (/\b(open|launch|start)\b.*\b(chrome|browser|google)\b/.test(s)) return { action:'open_browser', human:'open browser' };
  if (/\b(face auth|authenticate|unlock)\b/.test(s)) return { action:'face_auth', human:'authenticate your face' };
  return null;
}

// perform face auth check (very simple: presence detection) — you can extend to recognition
async function performFaceAuth() {
  try {
    const detections = await faceapi.detectAllFaces(video, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptors();
    return detections && detections.length > 0;
  } catch(e){
    return false;
  }
}

// init recognition
function initRecognition(){
  recog = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
  recog.continuous = false; // we will restart manually
  recog.interimResults = false;
  recog.lang = 'en-IN';

  recog.onstart = () => { debug('Listening...'); // visual pulse
    core.material.emissiveIntensity = 1.8;
  };

  recog.onresult = async (ev) => {
    const text = ev.results[0][0].transcript.trim();
    debug('Heard: ' + text);

    // check action
    const local = parseLocalCommand(text);
    if (local) {
      // face auth if sensitive
      if (local.action === 'face_auth' || local.action.startsWith('open_')) {
        // ask for permission by voice
        synth.cancel(); // stop any TTS
        speak(`Do you want me to ${local.human}? Say yes to confirm.`);
        // one-shot confirmation
        const confirmRec = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
        confirmRec.interimResults = false; confirmRec.lang = 'en-IN';
        confirmRec.onresult = async (e2) => {
          const reply = e2.results[0][0].transcript.toLowerCase();
          confirmRec.stop();
          if (reply.includes('yes')) {
            // for native commands require face auth
            const ok = await performFaceAuth();
            if (!ok) { speak('Face authentication failed. I will not execute the command.'); return; }
            // call local bridge
            try {
              const res = await fetch('/api/command', {
                method:'POST', headers:{'Content-Type':'application/json'},
                body: JSON.stringify({ action: local.action })
              });
              const j = await res.json();
              speak(j.message || 'Done.');
            } catch(err){
              console.error(err);
              speak('I could not reach the local bridge to execute the action.');
            }
          } else {
            speak('Cancelled.');
          }
        };
        confirmRec.onerror = () => { speak('Confirmation error. Cancelled.'); };
        confirmRec.start();
        return;
      }
    }

    // if not local command -> AI query via bridge
    speak('Thinking...');
    try {
      // ask backend (bridge) — ensures keys are server-side
      const r = await fetch('/api/ask', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ message: text })
      });
      if (!r.ok) throw new Error('AI backend error');
      const j = await r.json();
      const reply = j.reply || "I couldn't find an answer right now.";
      speak(reply);
    } catch(e){
      console.error(e);
      speak('I encountered an error connecting to the AI bridge.');
    }
  };

  recog.onend = () => { core.material.emissiveIntensity = 1.0; debug('Idle'); try{ recog.start(); }catch(e){} };
  recog.onerror = (e) => { debug('Recognition error: ' + e.message); try{ recog.start(); }catch(e){} };
  try { recog.start(); } catch(e){ debug('Recognition start failed: ' + e); }
}

// start recognition after small delay so TTS voices are loaded
setTimeout(()=>{ initRecognition(); }, 600);

// end of app.js
debug('Ansh UI initialized.');
