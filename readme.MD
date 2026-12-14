# 목표
- CD 구성
    - WEB/WAS 어플리케이션을 ArgoCD로 배포
- `ArgoCD`(GitOps를 구현하는 제품)는 kustomization.yaml을 모니터링함
    - CI에 의해서 파일이 변경되면(이미지의 태그값등) > 감지 > 쿠버네티스 명령어 -> .. -> pod 교체
    - CI와 느슨한 연결
- `GitOps`는 깃 저장소를 단일 공급원으로 삼아서 인프라, 어플리케이션 구성을 코드 형태로 관리, 배포 자동화하는 Devops 방법

# CD Workflow
```
- CI => push/PR => ... => kustomization.yaml 수정하게 진행
- ArgoCD kustomization.yaml 변화 감지 -> ... -> pod 순차 교체(배포) -> 무중단 서비스 업데이트 완성

----
개발자 push/PR
    |
    ▼
L CI 절차 진행됨
L kustomization.yaml의 태그 부분에 대한 변경 진행
L ArgoCD 자동 감지 (자체 스케줄에 의해)
L EKS Audo Mode 동기화 진행 (상태의 불일치 맞추는 과정)
L Pod 업데이트 순차 교체 진행
```

# 쿠버네티스 구성
- 변화된점
- 기능별로 yaml 구성 -> kustomizaion.yaml으로 전체 리소스 등록
- /k8s/overlay/dev/kustomizaion.yaml
    - argo cd가 `원격 저장소`에서 변화됨을 감지하는 모니터링 대상임
        - CI에서 PUSH/PR 완료되면 cd 원격 저장소의 kustomizaion.yaml 엑세스하여
        - 이미지의 태그값을 갱신 -> Argo CD 감지 -> 배포 진행 -> Pod 순차 교체
    - 저장소의 이미지의 태그값 관찰함