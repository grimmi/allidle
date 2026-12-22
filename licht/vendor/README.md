`three.js` ist [Three.js](https://threejs.org) 0.188.0 (MIT, siehe `LICENSE-three.txt`), auf die benötigten Teile
gekürzt. Nicht von Hand ändern. Neu erzeugen, falls einmal weitere Teile gebraucht werden: diese Datei als
`entry.js` in einen leeren Ordner legen, dort `npm install three` und
`npx esbuild entry.js --bundle --minify --format=esm --legal-comments=eof --outfile=three.js`.

```js
export {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color,
  ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, DoubleSide, DynamicDrawUsage, Group, HalfFloatType,
  HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LatheGeometry, MathUtils, Matrix4, Mesh,
  MeshStandardMaterial, OctahedronGeometry, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, PointLight, Points,
  Quaternion, Raycaster, Scene, ShaderMaterial, SphereGeometry, TetrahedronGeometry, TorusGeometry, Vector2, Vector3, WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
```
