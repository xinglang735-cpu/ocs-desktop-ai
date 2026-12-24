const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.MOCK_PORT || 18080);
const USERSCRIPT_PATH = process.env.OCS_USERSCRIPT || path.resolve(__dirname, '..', 'ocsjs', 'dist', 'ocs.user.js');

const apiRequests = [];
const serverLog = [];

function log(message) {
  const line = `${new Date().toISOString()} ${message}`;
  serverLog.push(line);
  console.log(line);
}

function send(res, status, body, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    ...extraHeaders
  });
  res.end(body);
}

function topPage(withQuestions) {
  const attachment = {
    jobid: 'job-1',
    job: true,
    property: { mid: 'mid-1', jobid: 'job-1', name: '章节测验', title: '章节测验' }
  };
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>OCS E2E 模拟超星学习页</title>
<style>
  body { font-family: "Microsoft YaHei", sans-serif; margin: 24px; background: #f6f7f9; color: #222; }
  h1 { font-size: 20px; }
  #test-status { margin: 16px 0; padding: 12px; background: #fff; border: 1px solid #ddd; white-space: pre-wrap; }
  iframe { width: 900px; height: 420px; border: 1px solid #bbb; background: #fff; }
</style>
<script>
  window.__mockState = { selected: [], submitted: false, confirmed: false, submitCalls: 0 };
  window.PCount = { next: function () { window.__mockState.nextCalled = true; } };
  window.$ = window.$ || function () { return { hide: function () { window.__mockState.workpopHidden = true; } }; };
  window.__withQuestions = ${withQuestions ? 'true' : 'false'};
  window.attachments = ${withQuestions ? `[${JSON.stringify(attachment)}]` : '[]'};
</script>
</head>
<body>
  <h1>模拟超星课程学习页</h1>
  <p>此页面用于本地端到端验证：OCS 识别章节测验 → 调用 mock OpenAI 接口 → 自动选择答案 → 调用提交函数。</p>
  <div id="test-status">等待 OCS 自动答题…</div>
  <div id="frame-holder"></div>
  <script>
    if (window.__withQuestions) {
      const iframe = document.createElement('iframe');
      iframe.id = 'question-frame';
      iframe.setAttribute('data', JSON.stringify({ jobid: 'job-1' }));
      iframe.src = '/chapter.html';
      document.getElementById('frame-holder').appendChild(iframe);
    }
  </script>
</body>
</html>`;
}

function chapterPage() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>模拟章节测验</title>
<style>
  body { font-family: "Microsoft YaHei", sans-serif; margin: 16px; }
  .TiMu { border: 1px solid #ccc; padding: 12px; margin-bottom: 12px; border-radius: 6px; }
  .Zy_TItle { font-weight: 600; margin-bottom: 10px; }
  ul { list-style: none; padding: 0; }
  li { display: flex; align-items: center; gap: 8px; padding: 6px; cursor: pointer; }
  li[aria-checked="true"] { background: #e8f3ff; }
  .after { padding: 4px 10px; border: 1px solid #bbb; border-radius: 4px; }
</style>
</head>
<body>
  <div class="testTit_status">未完成</div>
  <div class="TiMu">
    <div class="Zy_TItle"><div class="clearfix">1. (单选题) 1 + 1 等于多少？</div></div>
    <input type="hidden" id="answertype1" value="0">
    <ul>
      <li><label><input type="radio" name="q1" value="A"></label><div class="after">2</div></li>
      <li><label><input type="radio" name="q1" value="B"></label><div class="after">3</div></li>
    </ul>
  </div>
  <div id="submitted-status">未提交</div>
  <div id="confirmed-status">未确认</div>
  <script>
    window.btnBlueSubmit = function () {
      window.parent.__mockState.submitted = true;
      window.parent.__mockState.submitCalls++;
      document.getElementById('submitted-status').textContent = '已提交';
    };
    window.submitCheckTimes = function () {
      window.parent.__mockState.confirmed = true;
      document.getElementById('confirmed-status').textContent = '已确认';
    };
    document.addEventListener('click', function (event) {
      const option = event.target.closest && event.target.closest('.after');
      if (!option) return;
      const li = option.closest('li');
      const input = li && li.querySelector('input[type="radio"]');
      if (input) {
        input.checked = true;
        input.setAttribute('checked', 'checked');
      }
      if (li) li.setAttribute('aria-checked', 'true');
      const value = option.textContent.trim();
      if (!window.parent.__mockState.selected.includes(value)) {
        window.parent.__mockState.selected.push(value);
      }
    });
  </script>
</body>
</html>`;
}

function serveFile(res, filePath, contentType) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, 500, `读取文件失败: ${filePath}`);
      return;
    }
    send(res, 200, data, contentType);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') {
    send(res, 204, '');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/ocs.user.js') {
    log('GET /ocs.user.js');
    serveFile(res, USERSCRIPT_PATH, 'application/javascript; charset=utf-8');
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/setup')) {
    send(res, 200, topPage(false), 'text/html; charset=utf-8');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/knowledge/cards') {
    send(res, 200, topPage(url.searchParams.get('questions') !== '0'), 'text/html; charset=utf-8');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/chapter.html') {
    send(res, 200, chapterPage(), 'text/html; charset=utf-8');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/favicon.ico') {
    send(res, 204, '');
    return;
  }
  if (req.method === 'GET' && url.pathname === '/__state') {
    send(
      res,
      200,
      JSON.stringify(
        {
          apiRequests: apiRequests.map((r) => ({
            method: r.method,
            url: r.url,
            headers: r.headers,
            body: r.body
          })),
          serverLog
        },
        null,
        2
      ),
      'application/json; charset=utf-8'
    );
    return;
  }
  if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      let body = {};
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        // 保持空对象
      }
      apiRequests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body
      });
      log(`POST /v1/chat/completions auth=${req.headers.authorization || '(none)'} model=${body.model} bytes=${raw.length}`);

      const auth = req.headers.authorization || '';
      if (auth !== 'Bearer fake-key' || body.model !== 'mock-model') {
        send(
          res,
          401,
          JSON.stringify({ error: { message: 'mock unauthorized: bad API key or model' } }),
          'application/json; charset=utf-8'
        );
        return;
      }

      const prompt = JSON.stringify(body.messages || []);
      // 刻意返回“带推理过程 + 提到干扰项”的自由文本，而不是干净的 JSON：
      // 用来端到端验证自由文本答案解析、多候选处理以及 1+1 计算题匹配。
      const content = prompt.includes('1 + 1')
        ? '先看选项：A 是 2，B 是 3。1+1=2，所以 B 不对，故选 A。'
        : '经过分析，最终答案是 A。';
      apiRequests[apiRequests.length - 1].responseContent = content;
      send(
        res,
        200,
        JSON.stringify({
          id: 'chatcmpl-mock',
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: 'mock-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content },
              finish_reason: 'stop'
            }
          ],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }
        }),
        'application/json; charset=utf-8'
      );
    });
    return;
  }
  log(`${req.method} ${req.url} -> 404`);
  send(res, 404, 'not found');
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    log(`Mock server listening on http://127.0.0.1:${PORT}`);
    log(`Userscript: ${USERSCRIPT_PATH}`);
  });
}

module.exports = {
  server,
  PORT,
  apiRequests,
  serverLog
};
