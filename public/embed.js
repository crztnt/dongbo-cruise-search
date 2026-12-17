// ?embed=1 로 열리면 임베드 모드: 상단 제목을 숨기고, 내용 높이를 부모 페이지(iframe)에 알린다.
if (new URLSearchParams(location.search).has('embed')) {
  document.body.classList.add('embed');

  // documentElement.scrollHeight 는 iframe 보다 작아지지 않으므로(결과가 줄어도 그대로) 본문 실제 높이를 쓴다.
  const height = () => Math.ceil(document.body.getBoundingClientRect().height);
  const send = () => {
    const h = height();
    // 부모가 iframe 을 내용 높이만큼 늘려 놓았을 때만 안쪽 스크롤바를 없앤다(아직이면 내용이 잘리지 않게 남겨 둔다).
    document.documentElement.classList.toggle('embed-fit', innerHeight >= h - 1);
    parent.postMessage({ type: 'cruise-search-height', height: h }, '*');
  };

  new ResizeObserver(send).observe(document.body);
  addEventListener('load', send);

  // 부모 페이지(아임웹)의 수신 코드가 iframe 보다 늦게 준비되면 첫 메시지를 놓칠 수 있다.
  // 처음 몇 초 동안은 반복해서 보내 둔다.
  let n = 0;
  const burst = setInterval(() => { send(); if (++n >= 20) clearInterval(burst); }, 500);
  send();
}
