// ?embed=1 로 열리면 임베드 모드: 상단 제목을 숨기고, 내용 높이를 부모 페이지(iframe)에 알린다.
if (new URLSearchParams(location.search).has('embed')) {
  document.body.classList.add('embed');
  const send = () => parent.postMessage({ type: 'cruise-search-height', height: document.documentElement.scrollHeight }, '*');
  new ResizeObserver(send).observe(document.body);
  addEventListener('load', send);
}
