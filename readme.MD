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

# 모니터링 대시보드 설정
## 1. 모니터링 Application 산규 등록
   ```
   # cmd
   scripts\setup-monitoring.bat edu2ucoc devops_tf_k8s_cd main

   # macOS / Linux / Git Bash
   ./scripts/setup-monitoring.sh edu2ucoc devops_tf_k8s_cd main
   ---
    Warning: metadata.finalizers: "resources-finalizer.argocd.argoproj.io": prefer a domain-qualified finalizer name including a path (/) to avoid accidental conflicts with other finalizer writers
    application.argoproj.io/ai-cp2-03-monitoring created
    [OK] Argo CD monitoring Application 등록 완료
        생성 파일: C:\Users\Dell 3571\Desktop\workspaces\devops_tf_k8s_cd\scripts\..\argocd\monitoring-application.generated.yaml
        확인 명령: kubectl get application -n argocd ai-cp2-03-monitoring
   ```
    - 결과 확인
    ```
    kubectl get applications -n argocd
    ---
    NAME                   SYNC STATUS   HEALTH STATUS
    ai-cp2-03              Synced        Healthy
    ai-cp2-03-monitoring   OutOfSync     Missing         <- 확인
    ```

## 2. Argo CD를 이용한 Prometheus 및 Grafana 설치 
    - Argo CD 오픈(이미 되어 있으면 생략)
    ```
    scripts\open-argocd.bat

    ./scripts/open-argocd.sh
    ```

    - 브라우저 화면 > ai-cp2-03-monitoring Application을 선택 선택
    - 모니터링 설치 (Sync)
        - `SYNC` 클릭 
        - 옵션 유지
            ```
            - ☑ AUTO-CREATE NAMESPACE
            - ☑ SERVER-SIDE APPLY
            - ☑ RETRY
            ```
        - 하단의 `all` 클릭
        - `SYNCHRONIZE` 클릭
    - 설치 상태 확인
        ```
        kubectl get pods -n monitoring -w
        ---
        NAME                                                        READY   STATUS              RESTARTS   AGE
        alertmanager-kube-prometheus-stack-alertmanager-0           0/2     PodInitializing     0          15s
        kube-prometheus-stack-admission-create-cclgk                0/1     Completed           0          47s
        kube-prometheus-stack-grafana-648cfb7b95-zhgrn              0/3     ContainerCreating   0          28s
        kube-prometheus-stack-kube-state-metrics-5865f47984-jmbpr   1/1     Running             0          28s
        kube-prometheus-stack-operator-76f86f8c9d-7dbw4             1/1     Running             0          28s
        kube-prometheus-stack-prometheus-node-exporter-htr72        1/1     Running             0          27s
        kube-prometheus-stack-prometheus-node-exporter-r6pv9        1/1     Running             0          27s
        prometheus-kube-prometheus-stack-prometheus-0               0/2     PodInitializing     0          14s
        ```
    - Argo CD Application 상태도 확인
        ```
        kubectl get applications -n argocd
        ---
        NAME                   SYNC STATUS   HEALTH STATUS
        ai-cp2-03              Synced        Healthy
        ai-cp2-03-monitoring   Synced        Healthy            <- 목표 상태

    - pod 확인
        kubectl get pods -n monitoring
        --
        NAME                                                        READY   STATUS    RESTARTS   AGE
        alertmanager-kube-prometheus-stack-alertmanager-0           2/2     Running   0          3m55s
        kube-prometheus-stack-grafana-5f576cbf95-x8wzk              3/3     Running   0          93s
        kube-prometheus-stack-kube-state-metrics-5865f47984-jmbpr   1/1     Running   0          4m8s
        kube-prometheus-stack-operator-76f86f8c9d-7dbw4             1/1     Running   0          4m8s
        kube-prometheus-stack-prometheus-node-exporter-htr72        1/1     Running   0          4m7s
        kube-prometheus-stack-prometheus-node-exporter-r6pv9        1/1     Running   0          4m7s
        prometheus-kube-prometheus-stack-prometheus-0               2/2     Running   0          3m54s
        ```

## 3. Prometheus 접속 및 메트릭 수집 테스트
- Prometheus가 Kubernetes의 노드, Pod, 컨테이너 등의 메트릭을 정상적으로 수집하는지 확인하는 단계
- Prometheus Service 확인
    ```
    kubectl get svc -n monitoring
    ---
    NAME                                             TYPE        CLUSTER-IP       EXTERNAL-IP   PORT(S)                      AGE
    alertmanager-operated                            ClusterIP   None             <none>        9093/TCP,9094/TCP,9094/UDP   5m46s
    kube-prometheus-stack-alertmanager               ClusterIP   172.20.209.174   <none>        9093/TCP,8080/TCP            5m59s
    kube-prometheus-stack-grafana                    ClusterIP   172.20.207.37    <none>        80/TCP                       5m59s
    kube-prometheus-stack-kube-state-metrics         ClusterIP   172.20.97.89     <none>        8080/TCP                     5m59s
    kube-prometheus-stack-operator                   ClusterIP   172.20.229.77    <none>        443/TCP                      5m59s
    체크-> kube-prometheus-stack-prometheus                 ClusterIP   172.20.10.144    <none>        9090/TCP,8080/TCP            5m59s
    kube-prometheus-stack-prometheus-node-exporter   ClusterIP   172.20.169.215   <none>        9100/TCP                     5m59s
    prometheus-operated                              ClusterIP   None             <none>        9090/TCP                     5m45s
    ```
- Prometheus 접속 (Port Forward)
    ```
    kubectl port-forward -n monitoring svc/kube-prometheus-stack-prometheus 9090:9090
    ---
    Forwarding from 127.0.0.1:9090 -> 9090
    Forwarding from [::1]:9090 -> 9090
    => 이 상태 유지하면서 브라우저 접속 
    ```
    - http://localhost:9090

- 프로메테우스 대시보드에서 메트릭 수집 대상 확인
    - Prometheus 상단 화면 > Status >  Targets health (or http://localhost:9090/targets)


## 4. Grafana 접속 및 Prometheus 연동 확인
- Grafana 관리자 비밀번호 확인
```
scripts\get-grafana-password.bat

./scripts/get-grafana-password.sh
---
Tu7MyLB6KKQa0vshHsZOrM9CjrnyIvuNT4Lzm0e6
```

- Grafana Port Forward 실행
```
scripts\grafana-port-forward.bat

./scripts/grafana-port-forward.sh
---
pod/kube-prometheus-stack-grafana-5f576cbf95-x8wzk condition met
Forwarding from 127.0.0.1:3000 -> 3000
Forwarding from [::1]:3000 -> 3000
```

- Grafana 접속
```
http://localhost:3000
- admin, 비번(위에서 획득한 값)
```

- Prometheus 데이터 소스 확인 (자동인식)
```
Connections
 └── Data sources
      └── Prometheus
```
    - 아래 Connection 항목
    ```
    Prometheus server URL * http://kube-prometheus-stack-prometheus.monitoring:9090/
    ```

- 대시보드에서 실제 데이터 확인 > 왼쪽 Dashboards
    - 검색창에서 다음 이름을 검색
    ```
        Kubernetes / Compute Resources / Cluster => 목록 => 클릭
    ```
    - 대시보드 확인 (편집 가능)
        ![alt text](image.png)
        ![alt text](image-1.png)
        ![alt text](image-2.png)

## 5. Grafana Dashboard 모니터링 실습
- EKS 클러스터 전체 모니터링
    - 왼쪽 Dashboards > 검색
    ```
        Kubernetes / Compute Resources / Cluster
        - 전체 클러스터 CPU 사용률, 전체 메모리 사용률, 전체 CPU 대비 Pod 요청량, 전체 CPU 대비 Pod 제한량
        - 실제 CPU 사용량, 실제 메모리 사용량
    ```
- Namespace별 WEB/WAS 모니터링
    - 왼쪽 Dashboards > 검색
    ```
        Namespace
    ```
- 개별 Pod 모니터링
    - 왼쪽 Dashboards > 검색
    ```
        Kubernetes / Compute Resources / Pod
    ```
    - 설정값 예시
    ```
        resources:
            requests:
                cpu: 100m
                memory: 128Mi
            limits:
                cpu: 500m
                memory: 512Mi
    ```
    - 적용 
        ![alt text](image-3.png)
    
- HPA 상태 모니터링
    - 검색
    ```
    ai-cp2-03 Kubernetes Autoscaling
    ```

## 6. 부하 테스트 및 HPA 자동 확장
- 확인
```
kubectl get hpa -n ai-cp2-03
---
NAME   REFERENCE        TARGETS       MINPODS   MAXPODS   REPLICAS   AGE
was    Deployment/was   cpu: 2%/60%   1         3         1          143m
web    Deployment/web   cpu: 1%/60%   1         3         1          143m

kubectl top pods -n ai-cp2-03
---
NAME                   CPU(cores)   MEMORY(bytes)   
was-865799b674-x9485   2m           41Mi            
web-5b5bb6f44d-rtxms   1m           3Mi             

kubectl get nodes
---
NAME                  STATUS   ROLES    AGE    VERSION
i-02685eb5e47cd61b4   Ready    <none>   149m   v1.35.9-eks-577a51e
i-048ca19a17c4b3de0   Ready    <none>   143m   v1.35.9-eks-577a51e
```

- 그라파나 > 대시보드 > 검색 ( Namespace ) > 클릭 > 대시보드 가동

- 부하 변화 모니터링 구성
```
kubectl get hpa -n ai-cp2-03 -w
kubectl get pods -n ai-cp2-03 -w
kubectl get nodes -w
```
![alt text](image-4.png)

- 부하 발생시키기
    - Load Generator 실행
    ```
    # WEB에 부하 
    kubectl run load-generator -n ai-cp2-03 --image=busybox:1.36 --restart=Never -- /bin/sh -c "while sleep 0.01; do wget -q -O /dev/null http://web-service; done"

    # WAS에 직접 부하(부족하면)
    kubectl run load-was -n ai-cp2-03 --image=busybox:1.36 --restart=Never -- /bin/sh -c "while sleep 0.01; do wget -q -O /dev/null http://was-service:8000/health; done"
    ```
    ![alt text](image-5.png)
    ![alt text](image-6.png)

- 부하 테스트 종료 명령어
    ```
    kubectl delete pod load-generator -n ai-cp2-03 --ignore-not-found
    ```
    ![alt text](image-7.png)
    ![alt text](image-8.png)