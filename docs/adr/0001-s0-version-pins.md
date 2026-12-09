# ADR-0001 S0 런타임·프레임워크 버전 고정

- 날짜: 2026-12-09 · 상태: 확정 · 결정자: 개발 책임자

## 배경

개발 기획 및 구현 계획서 1장은 S0에서 호환 조합을 빌드로 검증하고 정확한 버전을 ADR에 남기도록 요구한다. three와 R3F·drei·postprocessing은 peer 범위가 엄격하므로 three를 `pnpm.overrides`로 단일 버전에 고정한다. 런타임·백엔드 버전은 multtae ADR-0001과 같은 근거로 동일하게 가져간다.

## 결정

| 영역 | 버전 | 근거 |
| --- | --- | --- |
| Node.js | 22.21.1 (`.nvmrc`) | 설치된 LTS |
| pnpm | 10.20.0 (`packageManager`) | frozen lockfile로 CI 재현 |
| TypeScript | 5.9.3 | NestJS `emitDecoratorMetadata` 호환(7.x 미검증) |
| three | **0.187.0** (`pnpm.overrides`) | postprocessing 6.39.x peer 범위 `>=0.168 <0.188`의 상한. @types/three 0.187.0 |
| @react-three/fiber | 9.8.2 | React 19 peer `>=19 <19.4` |
| @react-three/drei | 10.7.9 | R3F ^9 |
| @react-three/postprocessing / postprocessing | 3.2.2 / 6.39.6 | OutlineEffect(선택·호버 강조) |
| three-mesh-bvh | 0.10.0 | 클릭 raycast 가속 |
| zustand | 5.1.0 | 뷰어 스토어 |
| @gltf-transform/core·functions·extensions·cli | 4.5.1 | 샘플 생성·경량화·Meshopt |
| meshoptimizer | 1.3.0 | EXT_meshopt_compression 인코더·디코더 |
| Next.js | 15.5.29 | App Router. 16.x는 별도 ADR |
| React | 19.2.3 | Next 15.5·R3F 9 양쪽 호환 |
| vitest | 3.2.7 | |
| @playwright/test | 1.65.2 | Chromium SwiftShader로 WebGL 테스트 |
| zod | 4.6.7 | 매니페스트·DTO 공유 |
| NestJS / Prisma (1단계 S1부터) | 11.2.x / 6.19.x | multtae ADR-0001과 동일 |

## 0단계 샘플 자산 결정

계획서 부록 C는 URDF 메시(UR·Franka·Robotiq)를 Blender 헤드리스로 변환해 샘플을 만들도록 했으나, 개발 환경에 Blender·FreeCAD가 없다. 0단계는 **gltf-transform으로 프로그램 생성한 6축 로봇팔 + 평행 그리퍼 + 인스턴싱 체결 부품**(`fixtures/scripts/generate-sample.ts`)을 쓴다. 계층·노드 수·폴리곤 수를 성능 게이트에 맞게 제어할 수 있고 라이선스 문제가 없다. URDF 기반 실모델 변환은 S2 워커의 변환 단계 검증과 함께 수행한다.

## 영향

- 메이저 업그레이드(three 0.188+, R3F 10, Next 16, TS 7)는 각각 별도 ADR·브랜치에서 빌드·테스트 통과 후 반영한다.
- three 버전을 올릴 때는 postprocessing peer 상한을 먼저 확인한다.
