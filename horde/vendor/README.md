`three.js` ist [Three.js](https://threejs.org) 0.188.0 (MIT, siehe `LICENSE-three.txt`), auf die für Sperrzone benötigten Teile gekürzt.
Nicht von Hand ändern. Neu erzeugen wie in `licht/vendor/README.md` beschrieben, mit diesem `entry.js`:

```js
export {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, ClampToEdgeWrapping, Color, ConeGeometry, CustomBlending, CylinderGeometry,
  DataArrayTexture, DataTexture, DataUtils, DirectionalLight, DodecahedronGeometry, DoubleSide, DynamicDrawUsage, Euler, EquirectangularReflectionMapping, FloatType, Group,
  HalfFloatType, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  LinearSRGBColorSpace, MathUtils, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, NearestFilter, NoBlending, NoToneMapping, NormalBlending, OneFactor,
  OneMinusSrcAlphaFactor, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Points, Quaternion, Raycaster, RepeatWrapping, RGBADepthPacking,
  RGBAFormat, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, TorusGeometry, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
```
