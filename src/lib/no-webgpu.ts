// three-render-objects imports the whole WebGPU renderer (~170 kB gzip) for an option we never
// set (`useWebGPU`). vite.config.ts points `three/webgpu` here instead.
export class WebGPURenderer {}
