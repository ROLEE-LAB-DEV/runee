// 출시 빌드인지 알려 주는 값. 웹·디버그 빌드는 false다. 출시 빌드(mobile/scripts/build-release.mjs)는 복사본(www)의 이 파일만 true로 바꾼다.
// 출시 빌드에서는 잠정 원화 가격을 화면에서 뺀다(결제가 없는 판에서 값이 보이면 오해를 부른다).
export const RELEASE = false;
