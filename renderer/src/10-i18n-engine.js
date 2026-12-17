/* === AGLG_I18N_START === */
  // ---------------------------------------------------------------------------
  // Host zh-CN Localization Engine (adapted from agy-powertools native-i18n.js,
  // MIT License, Copyright (c) 2026 WhiteBr1ck and contributors)
  // ---------------------------------------------------------------------------
  (() => {
    if (typeof globalThis.__aglgI18n?.dispose === 'function') {
      try { globalThis.__aglgI18n.dispose(); } catch {}
    }

    const zh = new Map(typeof AGLG_I18N_ZH_ENTRIES !== "undefined" ? AGLG_I18N_ZH_ENTRIES : []);
    const homeSuggestions = new Map([["Brief me on my meetings every morning","每天早上为我汇总会议安排"],["Catch up on my recent meeting notes","帮我补上最近的会议纪要"],["Turn a doc into a slide deck","把文档转成幻灯片"],["Dismiss suggestion","忽略此建议"],["Build me a web app","帮我构建一个 Web 应用"],["Add a Gemini feature to my app","为我的应用添加 Gemini 功能"],["Bring over my setup from other Agentic Developer Tools","从其他 AI 开发工具导入配置"],["Check a BigQuery table for anomalies","检查 BigQuery 数据表中的异常"],["Build a dashboard from my sheet","根据表格构建数据看板"],["Analyze user trends and retention cohorts","分析用户趋势与留存队列"],["Query research databases for recent papers on a topic","检索科研数据库获取该主题最新论文"],["Explore the proteins behind our 24-hour body clock.","探索调控人体 24 小时生物钟的蛋白质。"],["Predict the functional impact of a genomic variant","预测基因组变异的功能影响"],["Explore the synthesis of aspirin.","探索阿司匹林的合成路线。"],["Build a page from my Figma design","根据 Figma 设计稿构建页面"],["Turn a screenshot into a web page","把截图转换成网页"],["Write a design brief from my research","根据调研内容撰写设计简报"],["Set up my environment","配置我的开发环境"]]);
    const homeStaticGreetings = new Map([["Welcome back. Where should we pick up?","欢迎回来。要从哪里继续？"],["Good to see you. What's next?","很高兴见到你。接下来做什么？"],["Hey there, what should we build today?","嗨，今天打算构建点什么？"],["Good to see you","很高兴见到你"]]);
    const homeGreetingRules = [{"source":"^Welcome back,[ \\t]+(.+?)\\s*\\.\\s*Where should we pick up\\?$","flags":"i","zh":"欢迎回来，$1 · 要从哪里继续？"},{"source":"^Good to see you,[ \\t]+(.+?)\\s*\\.\\s*What's next\\?$","flags":"i","zh":"很高兴见到你，$1 · 接下来做什么？"},{"source":"^Hey[ \\t]+(.+?)\\s*,\\s*what should we build today\\?$","flags":"i","zh":"你好，$1 · 今天一起构建什么？"},{"source":"^Good to see you,[ \\t]+(.+?)[.!]?$","flags":"i","zh":"很高兴见到你，$1"}].map(r => ({
      re: new RegExp(r.source, r.flags),
      zh: r.zh
    }));
    const homeSuggestionKeys = new Map([...homeSuggestions.keys()].map(k => [k.toLowerCase(), k]));
    const homeStaticGreetingKeys = new Map([...homeStaticGreetings.keys()].map(k => [k.toLowerCase(), k]));
    const menuOnlyLabels = new Set(["Project","Sort Conversations","Sort Projects","Auto Pin","Archived Only","Subtitles","Decorations","Open In","Built-in Browser (Default)","External Browser (Default)","Side Panel","Side Panel (Default)","Side Panel Preview (Default)","New Tab (Default)","Link Settings","Hide","Move Up","Move Down","Resolve","Keep Open","Inbox Mode","Working Section","Auto-Resolve","Last Activity","Any time","3 days","7 days","14 days","21 days","Manual Order","Sort Workspaces","File","Show Automations","Show Plugins","Subtitle","Project + Worktree","Workspace + Worktree","Repo","Only Unread","Only Archived","View Debug"]);
    const controlOnlyLabels = new Set(["Narrow","Wide","Fill","Find","Skip","Create","Ready","Unknown","Preview","Send","Fork","Folders","Download","Dismiss","Decline","Comment","Comments","Connectors","Voices","Show Less","Uncommitted","Branch","Inbox","Resolved","Standalone","Themes"]);
    const responseMenuLabels = new Set([
      'Copy Project Name', 'Project Settings', 'Reveal in Finder', 'Show in File Explorer', 'Show in File Manager', 'Delete Project',
      'Open In', 'Copy Link', 'Built-in Browser', 'Built-in Browser (Default)', 'External Browser', 'External Browser (Default)',
      'Side Panel', 'Side Panel (Default)', 'Side Panel Preview', 'Side Panel Preview (Default)', 'New Tab', 'New Tab (Default)', 'Settings', 'Link Settings', 'Copy',
      'Open in Built-in Browser', 'Open in External Browser', 'Open in Side Panel', 'Open in Side Panel Preview', 'Open in New Tab',
      'Hide Seasonal Touches'
    ]);

    const STEP_ACTION_PHRASES = new Map([
      ['explored file', '探索文件'],
      ['explored files', '探索文件'],
      ['explored artifact', '探索产物'],
      ['explored artifacts', '探索产物'],
      ['explored', '探索'],
      ['ran command', '运行命令'],
      ['ran commands', '运行命令'],
      ['ran', '运行'],
      ['edited file', '编辑文件'],
      ['edited files', '编辑文件'],
      ['edited artifact', '编辑产物'],
      ['edited artifacts', '编辑产物'],
      ['edited', '编辑'],
      ['read file', '读取文件'],
      ['read files', '读取文件'],
      ['read', '读取'],
      ['searched files', '搜索文件'],
      ['searched file', '搜索文件'],
      ['searched', '搜索'],
      ['analyzed', '分析'],
      ['listed', '列出'],
      ['executed', '执行']
    ]);

    function translateStepList(text) {
      if (!text.includes(',')) return null;
      const parts = text.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length < 2) return null;
      const translated = [];
      for (const part of parts) {
        const direct = STEP_ACTION_PHRASES.get(part.toLowerCase());
        if (direct) {
          translated.push(direct);
          continue;
        }
        const m = part.match(/^(Explored|Edited|Read|Searched|Analyzed)\s+(\d+)\s+(files?|artifacts?)$/i)
          || part.match(/^Ran\s+(\d+)\s+(commands?)$/i);
        if (!m) return null;
        if (/^ran$/i.test(part.split(/\s+/)[0])) {
          translated.push(`运行 ${m[1]} 条命令`);
        } else {
          const verbMap = { explored: '探索', edited: '编辑', read: '读取', searched: '搜索', analyzed: '分析' };
          const noun = /^artifact/i.test(m[3]) ? '个产物' : '个文件';
          translated.push(`${verbMap[m[1].toLowerCase()] || m[1]} ${m[2]} ${noun}`);
        }
      }
      return translated.join('、');
    }

    function nativeTranslation(text) {
      if (text === 'Project') return '项目';
      if (zh.has(text)) return zh.get(text);
      if (!/[A-Za-z]/.test(text)) return null;
      if (/^overview\s+.\s+from the narrator['’]s notes$/i.test(text)) return '概览 - 来自旁白笔记';
      const plan = text.match(/^Your [Pp]lan:\s*(.+)$/); if (plan) return `当前套餐：${plan[1]}`;
      const upgradeHighest = text.match(/^You can upgrade to an? higher (.+?) plan to receive the highest rate limits\.$/); if (upgradeHighest) return `可升级至更高阶的 ${upgradeHighest[1]} 套餐以获得最高额度。`;
      const upgradePlan = text.match(/^You can upgrade to an? (.+?) plan to receive higher rate limits\.$/); if (upgradePlan) return `可升级至 ${upgradePlan[1]} 套餐以获得更高额度。`;
      const apiKeyUsage = text.match(/^to use Gemini models at API pricing for chats in (.+?)\.$/); if (apiKeyUsage) return `以按 API 价格在 ${apiKeyUsage[1]} 中使用 Gemini 模型。`;
      const credits = text.match(/^Available AI Credits:\s*(.+)$/i); if (credits) return `可用 AI 积分：${credits[1]}`;
      const shared = text.match(/^Shared with:\s*(.+)$/i); if (shared) return `共享额度模型：${shared[1]}`;
      const toolsCount = text.match(/^(\d+)\s+tools?$/i); if (toolsCount) return `${toolsCount[1]} 个工具`;
      const showMoreCount = text.match(/^Show more \((\d+)\)$/i); if (showMoreCount) return `显示更多 (${showMoreCount[1]})`;
      const thoughtFor = text.match(/^Thought for (\d+)s$/); if (thoughtFor) return `思考了 ${thoughtFor[1]} 秒`;
      const thoughtLong = text.match(/^Thought for (\d+)m(?:\s+(\d+)s)?$/); if (thoughtLong) return `思考了 ${thoughtLong[1]} 分${thoughtLong[2] ? ` ${thoughtLong[2]} 秒` : ''}`;
      const thinkingFor = text.match(/^Thinking for (\d+)s$/); if (thinkingFor) return `正在思考 ${thinkingFor[1]} 秒`;
      const thinkingLong = text.match(/^Thinking for (\d+)m(?:\s+(\d+)s)?$/); if (thinkingLong) return `正在思考 ${thinkingLong[1]} 分${thinkingLong[2] ? ` ${thinkingLong[2]} 秒` : ''}`;
      const stepOf = text.match(/^Step (\d+) of (\d+)$/); if (stepOf) return `第 ${stepOf[1]} / ${stepOf[2]} 步`;
      let m;
      if ((m = text.match(/^(.+?)\.\s*Leaving on ([A-Za-z]+\s+\d+(?:,\s*\d{4})?)\.?$/))) {
        const base = zh.get(m[1]) || zh.get(`${m[1]}.`);
        if (base) return `${base.replace(/[。.]$/, '')}。将于 ${m[2]} 下线。`;
      }
      if ((m = text.match(/^Leaving on ([A-Za-z]+\s+\d+(?:,\s*\d{4})?)\.?$/))) return `将于 ${m[1]} 下线。`;
      if ((m = text.match(/^Show (\d+) earlier steps?$/))) return `显示更早的 ${m[1]} 步`;
      if ((m = text.match(/^(\d+)\s+results?$/))) return `${m[1]} 条结果`;
      if ((m = text.match(/^(\d+)\s+questions?$/))) return `${m[1]} 个问题`;
      if ((m = text.match(/^Show (\d+) [Mm]ore$/))) return `显示其余 ${m[1]} 项`;
      if ((m = text.match(/^Select Sidebar Item (\d+)$/))) return `切换到侧栏第 ${m[1]} 项`;
      if ((m = text.match(/^Move to Group:\s*(.+)$/))) return `移动到分组：${m[1]}`;
      if ((m = text.match(/^All changes since (.+)$/))) return `自 ${m[1]} 以来的全部更改`;
      if ((m = text.match(/^(\d+) tasks? running$/))) return `${m[1]} 个任务运行中`;
      if ((m = text.match(/^(\d+) pinned conversations?$/))) return `${m[1]} 个置顶会话`;
      if ((m = text.match(/^Version (\d[\w.-]*)$/))) return `版本 ${m[1]}`;
      if ((m = text.match(/^Show (\d+) more subagents?$/))) return `显示其余 ${m[1]} 个子智能体`;
      if ((m = text.match(/^Exited with code (\d+)$/))) return `退出码 ${m[1]}`;
      if ((m = text.match(/^Showing latest (\d+) browser steps?$/))) return `显示最近 ${m[1]} 个浏览器步骤`;
      if ((m = text.match(/^(\d+)\s+browser steps?$/))) return `${m[1]} 个浏览器步骤`;
      if ((m = text.match(/^Explored (\d+) files?$/))) return `探索了 ${m[1]} 个文件`;
      if ((m = text.match(/^Explored (\d+) artifacts?$/))) return `探索了 ${m[1]} 个产物`;
      if ((m = text.match(/^Analyzed (\d+) files?$/))) return `已分析 ${m[1]} 个文件`;
      if ((m = text.match(/^Edited (\d+) files?$/))) return `已编辑 ${m[1]} 个文件`;
      if ((m = text.match(/^Edited (\d+) artifacts?$/))) return `已编辑 ${m[1]} 个产物`;
      if ((m = text.match(/^Ran (\d+) commands?$/))) return `已运行 ${m[1]} 条命令`;
      if ((m = text.match(/^Read (\d+) files?$/))) return `已读取 ${m[1]} 个文件`;
      if ((m = text.match(/^Searched (\d+) files?$/))) return `已搜索 ${m[1]} 个文件`;
      if ((m = text.match(/^Waiting for (\d+) timers?$/))) return `等待 ${m[1]} 个计时器`;
      if ((m = text.match(/^(\d+) subagents? running$/))) return `${m[1]} 个子智能体运行中`;
      if ((m = text.match(/^(\d+) background tasks? running$/))) return `${m[1]} 个后台任务运行中`;
      if ((m = text.match(/^Swarm Worker \((.+)\)$/))) return `蜂群成员 (${m[1]})`;
      if ((m = text.match(/^Worked for ([0-9a-zA-Z\s<>]+?)(?:\s*[\u00b7\u2022]\s*(\d+)\s+(updates?|steps?))?$/))) {
        const dur = m[1].trim().replace(/(\d+)\s*h\b/g, '$1小时').replace(/(\d+)\s*m\b/g, '$1分').replace(/(\d+)\s*s\b/g, '$1秒').replace(/(小时|分)\s+(?=\d)/g, '$1');
        return `用时 ${dur}${m[2] ? (m[3].startsWith('step') ? ` ${m[2]} 步` : ` ${m[2]} 条进度`) : ''}`;
      }
      if ((m = text.match(/^(?:[\u00b7\u2022]\s*)?(\d+)\s+updates?$/))) return `${m[1]} 条进度`;
      if ((m = text.match(/^(?:[\u00b7\u2022]\s*)?(\d+)\s+steps?$/))) return `${m[1]} 步`;
      if ((m = text.match(/^(\d+)\/(\d+)\s+steps?$/))) return `${m[1]}/${m[2]} 步`;
      if ((m = text.match(/^(\d+)\s*([smhd])\s+ago$/i))) {
        const unit = { s: '秒前', m: '分钟前', h: '小时前', d: '天前' }[m[2].toLowerCase()];
        return `${m[1]} ${unit}`;
      }
      const stepList = translateStepList(text);
      if (stepList) return stepList;
      if ((m = text.match(/^Yes, allow downloads from (.+) for this run$/))) return `是，本次允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, allow downloads from (.+) in this conversation$/))) return `是，在本会话中允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, always allow downloads from (.+)$/))) return `是，始终允许从 ${m[1]} 下载`;
      if ((m = text.match(/^Yes, and always allow '(.+)' in this conversation$/))) return `是，并在本会话中始终允许 '${m[1]}'`;
      if ((m = text.match(/^Yes, and always allow '(.+)'$/))) return `是，并始终允许 '${m[1]}'`;
      if ((m = text.match(/^Yes, save rule for '(.+)' in this conversation$/))) return `是，在本会话中为 '${m[1]}' 保存规则`;
      if ((m = text.match(/^Yes, save rule for '(.+)' globally$/))) return `是，全局为 '${m[1]}' 保存规则`;
      if ((m = text.match(/^Yes, allow (.+) in this conversation$/))) return `是，在本会话中允许 ${m[1]}`;
      if ((m = text.match(/^Yes, always allow (.+)$/))) return `是，始终允许 ${m[1]}`;
      const quota = text.match(/^You have used some of your (weekly|5-hour) limit, it will fully refresh in (.+)\.$/);
      if (quota) {
        const duration = quota[2].replace(/(\d+) days?/g, '$1 天').replace(/(\d+) hours?/g, '$1 小时').replace(/(\d+) minutes?/g, '$1 分钟').replace(/(\d+) seconds?/g, '$1 秒').replace(/,\s*| and /g, ' ');
        return `${quota[1] === 'weekly' ? '周额度' : '5 小时额度'}将在 ${duration}后重置。`;
      }
      const projects = text.match(/^(\d+) projects?$/); if (projects) return `${projects[1]} 个项目`;
      const breakdown = text.match(/^Show (\d+) breakdowns?$/); if (breakdown) return `显示 ${breakdown[1]} 项明细`;
      const feedback = text.match(/^Send feedback as (.+)$/); if (feedback) return `以 ${feedback[1]} 提交反馈`;
      const seeAll = text.match(/^See all \((\d+)\)$/i); if (seeAll) return `查看全部 (${seeAll[1]})`;
      const filesChanged = text.match(/^(\d+) Files? With Changes$/); if (filesChanged) return `${filesChanged[1]} 个文件有更改`;
      const filesChangedInline = text.match(/^(\d+) files? changed$/i); if (filesChangedInline) return `${filesChangedInline[1]} 个文件已更改`;
      const pctLeft = text.match(/^(\d+(?:\.\d+)?)%\s+left$/i); if (pctLeft) return `剩余 ${pctLeft[1]}%`;
      const resetsIn = text.match(/^Resets in (.+)$/);
      if (resetsIn) {
        const dur = resetsIn[1].replace(/(\d+)\s*d\b/g, '$1 天').replace(/(\d+)\s*h\b/g, '$1 小时').replace(/(\d+)\s*m\b/g, '$1 分钟').replace(/(\d+)\s*s\b/g, '$1 秒').replace(/(\d+)\s*days?/g, '$1 天').replace(/(\d+)\s*hours?/g, '$1 小时').replace(/(\d+)\s*minutes?/g, '$1 分钟').replace(/(\d+)\s*seconds?/g, '$1 秒').replace(/\s+/g, ' ').trim();
        return `${dur}后重置`;
      }
      if ((m = text.match(/^(\d+)\s+posts?$/))) return `${m[1]} 条动态`;
      if ((m = text.match(/^(\d+)\s+members?$/))) return `${m[1]} 名成员`;
      if ((m = text.match(/^(\d+)\s+frames?$/))) return `${m[1]} 帧`;
      if ((m = text.match(/^(\d+) of (\d+) tasks done$/))) return `已完成 ${m[1]} / ${m[2]} 项任务`;
      if ((m = text.match(/^(\d+) of (\d+) done$/))) return `已完成 ${m[1]} / ${m[2]}`;
      if ((m = text.match(/^(\d+) of (\d+)$/))) return `${m[1]} / ${m[2]}`;
      if ((m = text.match(/^\+(\d+) more$/))) return `另有 ${m[1]} 项`;
      if ((m = text.match(/^Waiting on @(.+)$/))) return `等待 @${m[1]}`;
      if ((m = text.match(/^Waiting on (\d+)$/))) return `等待 ${m[1]} 位成员`;
      if ((m = text.match(/^Working for @(.+)$/))) return `正为 @${m[1]} 处理`;
      if ((m = text.match(/^@([^\s]+) ran out of quota$/))) return `@${m[1]} 额度已耗尽`;
      if ((m = text.match(/^@([^\s]+) looks stuck$/))) return `@${m[1]} 疑似卡住`;
      if ((m = text.match(/^@([^\s]+) hit an error$/))) return `@${m[1]} 发生错误`;
      if ((m = text.match(/^From ([a-zA-Z0-9_@.-]+)$/))) return `来自 ${m[1]}`;
      if ((m = text.match(/^To ([a-zA-Z0-9_@.-]+)$/))) return `提及 ${m[1]}`;
      if ((m = text.match(/^Open @([a-zA-Z0-9_.-]+)$/))) return `打开 @${m[1]}`;
      if ((m = text.match(/^Go to #(\d+) on the Board$/))) return `在讨论板查看 #${m[1]}`;
      if ((m = text.match(/^Go to #(\d+) \((.+)\)$/))) return `跳转到 #${m[1]}（${m[2]}）`;
      if ((m = text.match(/^Go to #(\d+)$/))) return `跳转到 #${m[1]}`;
      if ((m = text.match(/^Everyone in #(.+)$/))) return `#${m[1]} 频道全部成员`;
      if ((m = text.match(/^#(.+) is archived: this addresses nobody$/))) return `#${m[1]} 已归档：此提及不会通知任何人`;
      if ((m = text.match(/^Exporting (\d+)%$/))) return `正在导出 ${m[1]}%`;
      if ((m = text.match(/^Exporting (.+)…$/))) return `正在导出 ${m[1]}…`;
      if ((m = text.match(/^Rendering (.+)…$/))) return `正在渲染 ${m[1]}…`;
      if ((m = text.match(/^Exported (.+) \((.+)\)$/))) return `已导出 ${m[1]}（${m[2]}）`;
      if ((m = text.match(/^Download (.+\.gif)$/))) return `下载 ${m[1]}`;
      if ((m = text.match(/^GIF ready \((.+)\) — right-click image to save\.$/))) return `GIF 已就绪（${m[1]}），右键图片即可保存。`;
      if ((m = text.match(/^The narrator's last step failed:\s*(.+)$/))) return `旁白员上一步失败：${m[1]}`;
      if ((m = text.match(/^paused:\s*(quota|error)$/))) return m[1] === 'quota' ? '已暂停：额度不足' : '已暂停：发生错误';
      if ((m = text.match(/^Coordinator\s+.\s+(\d+) of (\d+) done(?:\s+.\s+(Needs you|需要你处理))?$/))) return `协调者 ${m[1]} / ${m[2]} 已完成${m[3] ? ' 需要你处理' : ''}`;
      if ((m = text.match(/^read #(\d+)(?:\s+.\s+updated (.+))?$/))) return `已读至 #${m[1]}${m[2] ? ` 更新于 ${m[2]}` : ''}`;
      if ((m = text.match(/^last seen (\d+)\s*([smhd])\s+ago$/))) {
        const unit = { s: '秒', m: '分钟', h: '小时', d: '天' }[m[2]];
        return `${m[1]} ${unit}前活跃`;
      }
      if ((m = text.match(/^Narrator read up to #(\d+) of (\d+)$/))) return `旁白员已读至 #${m[1]} / ${m[2]}`;
      if ((m = text.match(/^Opening (.+)'s conversation needs the app\.$/))) return `打开 ${m[1]} 的会话需要在客户端中操作。`;
      if ((m = text.match(/^Copied “(.+)”\. Paste it to the coordinator and say what you want changed\.$/))) return `已复制“${m[1]}”，可粘贴给协调者说明你想修改的内容。`;
      if ((m = text.match(/^over (\d+[smhd](?:\s+\d+[smhd])?)$/))) return `跨度 ${m[1]}`;
      if ((m = text.match(/^Price per 1M tokens \(([A-Z]{3})\)$/))) return `每百万 Token 单价 (${m[1]})`;
      if ((m = text.match(/^Priced (\d+) \/ (\d+) requests$/))) return `已定价 ${m[1]} / ${m[2]} 次请求`;
      return null;
    }

    const pluginExcluded = '[data-aglg-root],[data-agy-powertools-root],[data-agy-ext-root],[data-agy-management-page]';
    const terminalExcluded = '[data-testid*="terminal"]:not([data-testid="overview-panel-row-terminal"]):not([data-testid="aux-pane-terminals-section"]):not([data-testid="toggle-bottom-terminal-panel"]):not([data-testid="bottom-terminal-panel-new"]):not([data-testid="bottom-terminal-panel-close"]):not([data-testid="terminal-add-button"]):not([data-testid="new-tab-card-new-terminal"]):not([data-testid="shortcut-row-terminal.sendSelectionToAgent"]):not([data-testid="shortcut-row-terminalSelectAll"])';
    const responseBody = '[data-testid="planner-response-text"],[data-markdown-root]';
    const excluded = `${pluginExcluded},[translate="no"],${responseBody},[data-testid="user-input-step"],[contenteditable],pre,code,kbd,samp,script,style,textarea,input,[data-project-label],.monaco-editor,.monaco-diff-editor,.view-lines,.cm-editor,.cm-content,.xterm,.code-block,.font-mono,.shiki,.hljs,[data-testid*="diff"],[data-testid*="code-viewer"],[data-testid*="file-viewer"],[data-testid*="file-content"],[data-testid*="editor-content"],${terminalExcluded},.post-body,.post-md,#ov-frame,.raw,.raw-pre,.swarm-title`;
    const attrExcluded = `${pluginExcluded},[translate="no"],${responseBody},[data-testid="user-input-step"],pre,code,kbd,samp,script,style,[data-project-label],.monaco-editor,.monaco-diff-editor,.view-lines,.cm-editor,.cm-content,.xterm,.code-block,.font-mono,.shiki,.hljs,[data-testid*="diff"],[data-testid*="code-viewer"],[data-testid*="file-viewer"],[data-testid*="file-content"],[data-testid*="editor-content"],${terminalExcluded},.post-body,.post-md,#ov-frame,.raw,.raw-pre,.swarm-title`;
    const menuRoles = '[role="menu"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]';
    const conversationRows = '[data-testid="conversation-row-sidebar"],[data-testid="conversation-row-history"]';
    const conversationNav = 'nav,aside,[role="navigation"],[data-testid="sidebar-navigation-items"],[data-testid*="sidebar"]';
    const conversationRowControls = '[role="menu"],[role="menuitem"],[role="tooltip"],[role="img"],[data-testid*="subtitle"],[data-testid*="status"],[data-testid*="draft"],.text-muted-foreground';
    const nativeMenuPopup = '[data-testid="context-menu-popup"],[data-testid="context-menu-submenu-popup"]';
    const hardExcluded = excluded.replace(responseBody + ',', '');
    const hardAttrExcluded = attrExcluded.replace(responseBody + ',', '');
    const menuContext = menuRoles + ',[role="listbox"],[role="tooltip"],label';
    const controlContext = menuRoles + ',[role="listbox"],[role="combobox"],[role="tab"],[role="radio"],[role="tooltip"],button,label';
    const localizedAttributes = ['placeholder', 'title', 'aria-label'];
    const proseNoMenuTags = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'SPAN', 'A', 'STRONG', 'EM', 'B', 'I', 'DEL', 'S', 'HR', 'BR', 'IMG', 'SVG', 'PATH']);
    const codeViewerFastSkip = '.monaco-editor,.monaco-diff-editor,.view-lines,.cm-editor,.cm-content,.xterm,.shiki,.hljs,.code-block,pre,code,[data-testid*="code-viewer"],[data-testid*="file-viewer"],[data-testid*="file-content"],[data-testid*="editor-content"],[data-testid*="diff"]';
    const sidePanelBodySel = '[data-side-panel-body="true"]';
    const mainChatBodySel = '[data-main-content-body="true"]';
    const mainChatBulkSel = '[data-main-content-body="true"],[data-testid="conversation-view"],[data-testid="autoscroll-viewport"],[data-testid="agent-response"],[data-step-rows],[data-step-list]';

    const homeSurface = '[data-testid="home-screen"],[data-testid="home-view"],[data-testid="welcome-screen"],.agy-home,[data-testid="suggested-actions-section"]';
    const homeHeading = 'h1,h2,h3,[role="heading"]';
    const homeControl = 'button,[role="button"]';
    const conversationView = '[data-testid="conversation-view"]';
    const conversationContent = '[data-testid="agent-response"]';

    function isSidebarConversationTitle(el) {
      const row = el?.closest?.(conversationRows);
      const link = el?.closest?.('a[href^="/c/"]');
      if ((!row && !link?.closest?.(conversationNav)) || el.closest?.(conversationRowControls)) return false;
      if (link) return !el.closest?.('button,[role="button"]');
      return Boolean(row && el.closest?.('[data-testid*="conversation-title"],span.truncate.inline-block'));
    }

    function canTranslateResponseMenu(el, source) {
      if (!responseMenuLabels.has(source) || el.closest?.(hardExcluded)) return false;
      const menu = el.closest?.(menuRoles);
      if (!menu?.closest?.(nativeMenuPopup)) return false;
      const body = el.closest(responseBody);
      return Boolean(body && body !== menu && body.contains?.(menu));
    }

    function localizeHome(text, element, attribute) {
      const source = text.trim();
      const normalized = source.replaceAll('\u2019', "'");
      const key = homeSuggestionKeys.get(normalized.toLowerCase());
      const staticGreetingKey = !key && !attribute ? homeStaticGreetingKeys.get(normalized.toLowerCase()) : undefined;
      let greetingMatch = null;
      let greetingRule = null;
      if (!key && !staticGreetingKey && !attribute) {
        for (const rule of homeGreetingRules) {
          const m = normalized.match(rule.re);
          if (m) { greetingMatch = m; greetingRule = rule; break; }
        }
      }
      const isGreeting = Boolean(staticGreetingKey || greetingMatch);
      if (!key && !isGreeting) return undefined;
      if (attribute === 'aria-label' && key !== 'Dismiss suggestion') return undefined;
      if (attribute && attribute !== 'title' && attribute !== 'aria-label') return undefined;
      if (element) {
        const isEmptyStageGreeting = isGreeting && !attribute
          && !element.closest?.('.bg-sidebar, .surface-composer, [data-testid="user-input-step"], [data-testid="agent-response"]')
          && !document.querySelector('[data-testid="user-input-step"], [data-testid="agent-response"]');
        const inHome = element.closest?.(homeSurface);
        if (element.closest?.(excluded) || element.closest?.(conversationContent)
          || (!inHome && !isEmptyStageGreeting && element.closest?.(conversationView))
          || (!(inHome && !attribute) && !isEmptyStageGreeting && !element.closest?.(isGreeting ? homeHeading : homeControl))) {
          return null;
        }
      }
      const copy = key ? homeSuggestions.get(key) : staticGreetingKey ? homeStaticGreetings.get(staticGreetingKey) : greetingRule.zh;
      return greetingMatch ? copy.replace('$1', () => String(greetingMatch[1] || '').trim()) : copy;
    }

    const translationCache = new Map();
    function translation(source) {
      if (homeSuggestionKeys.has(source.trim().toLowerCase())) return null;
      if (translationCache.has(source)) return translationCache.get(source);
      const value = nativeTranslation(source);
      if (translationCache.size >= 4096) translationCache.delete(translationCache.keys().next().value);
      translationCache.set(source, value);
      return value;
    }

    function domTranslation(source, element, attribute, skipHome = false) {
      if (!skipHome) {
        const home = localizeHome(source, element, attribute);
        if (home !== undefined) return home;
      }
      return attribute === 'aria-label' ? null : translation(source);
    }

    const originals = new Map();
    const attrs = new Map();
    let translatedSubtrees = new WeakSet();
    let enabled = false;
    let initialized = false;
    let disposed = false;
    let observing = false;
    let lastPruneAt = 0;

    function hasExternalChineseLocalizer() {
      const ext = globalThis.__agyLocalization;
      if (!ext || !ext.language || ext.language === 'en') return false;
      if (document.querySelector('[data-agy-powertools-root]')) return true;
      const newConv = document.querySelector('[data-testid="new-conversation-button"]');
      if (newConv && originals.size === 0 && !/New Conversation/i.test(newConv.textContent || '')) return true;
      return false;
    }

    function markTranslated(el) {
      for (let cur = el; cur && typeof cur === 'object' && !translatedSubtrees.has(cur); cur = cur.parentElement) {
        translatedSubtrees.add(cur);
      }
    }

    function restoreText(node) {
      const saved = originals.get(node);
      if (saved && node.nodeValue === saved.last) node.nodeValue = saved.original;
      originals.delete(node);
    }

    function restoreAttribute(el, name, saved) {
      if (saved && el.getAttribute(name) === saved.last) el.setAttribute(name, saved.original);
      el.removeAttribute?.('data-agy-original-' + name);
    }

    function pruneDisconnected(force = false) {
      const now = Date.now();
      if (!force && now - lastPruneAt < 3000) return;
      lastPruneAt = now;
      for (const [node] of originals) if (!node.isConnected) restoreText(node);
      for (const [elNode, record] of attrs) {
        if (!elNode.isConnected) {
          for (const [name, saved] of Object.entries(record)) restoreAttribute(elNode, name, saved);
          attrs.delete(elNode);
        }
      }
    }

    function splitText(node) {
      const parent = node.parentElement;
      if (!parent || (parent.tagName !== 'P' && parent.tagName !== 'BUTTON') || (parent.childNodes?.length || 0) <= 1) {
        return false;
      }
      const expected = parent.matches?.('[data-testid="sidecar-list-empty"] > p:first-child')
        ? 'No automations yet'
        : parent.matches?.('[data-testid="delete-project-button"]')
          ? 'Delete Project'
          : null;
      if (!expected) return false;
      const parts = [...(parent.childNodes || [])].filter(child => child.nodeType === 3);
      const source = parts.map(part => {
        const entry = originals.get(part);
        return entry && part.nodeValue === entry.last ? entry.original : part.nodeValue;
      });
      if (source.join('') !== expected) {
        for (const part of parts) {
          const entry = originals.get(part);
          if (entry?.split && part.nodeValue === entry.last) {
            part.nodeValue = entry.original;
            originals.delete(part);
          }
        }
        return false;
      }
      const hit = translation(expected);
      for (let i = 0; i < parts.length; i++) {
        const translated = hit == null ? source[i] : i === 0 ? hit : '';
        if (parts[i].nodeValue !== translated) parts[i].nodeValue = translated;
        if (hit == null) {
          originals.delete(parts[i]);
        } else {
          originals.set(parts[i], { original: source[i], last: translated, split: true });
          markTranslated(parent);
        }
      }
      return true;
    }

    function projectDeleteDescription(node) {
      const parent = node.parentElement;
      const description = parent.tagName === 'STRONG' ? parent.parentElement : parent;
      if (description?.tagName !== 'SPAN') return false;
      const marker = [...(description.childNodes || [])].find(part => {
        const entry = originals.get(part);
        return part.nodeType === 3 && (entry && part.nodeValue === entry.last ? entry.original : part.nodeValue) === 'Permanently delete';
      });
      if (!marker || !description.closest?.('div')?.parentElement?.querySelector?.('[data-testid="delete-project-button"]')) return false;
      const entry = originals.get(node);
      const original = entry && node.nodeValue === entry.last ? entry.original : node.nodeValue;
      let target;
      if (parent === description) {
        if (original === 'Permanently delete') target = '永久删除';
        else if (original === ' including ') target = '，包括 ';
        else if (original === '.') target = '。';
      } else {
        const strong = [...(description.children || [])].filter(child => child.tagName === 'STRONG');
        if (parent === strong[0]) return true;
        if (parent !== strong[1]) return false;
        const active = original.match(/^(\d+) active conversations?(?: and (\d+) archived conversations?)?$/);
        const archived = original.match(/^(\d+) archived conversations?$/);
        if (active) target = `${active[1]} 个活动会话${active[2] ? `和 ${active[2]} 个已归档会话` : ''}`;
        else if (archived) target = `${archived[1]} 个已归档会话`;
      }
      if (target === undefined) return true;
      if (node.nodeValue !== target) node.nodeValue = target;
      if (target === original) {
        originals.delete(node);
      } else {
        originals.set(node, { original, last: target });
        markTranslated(node.parentElement);
      }
      return true;
    }

    const splitGreetingPatterns = [
      { prefix: 'Hey', suffixRe: /^,?\s*what should we build today\?$/i, zhPrefix: '你好，', zhSuffix: ' · 今天一起构建什么？' },
      { prefix: 'Welcome back', suffixRe: /^,?\s*Where should we pick up\?$/i, zhPrefix: '欢迎回来，', zhSuffix: ' · 要从哪里继续？' },
      { prefix: 'Good to see you', suffixRe: /^,?\s*What['\u2019]s next\?$/i, zhPrefix: '很高兴见到你，', zhSuffix: ' · 接下来做什么？' }
    ];

    function splitHomeGreeting(node) {
      const parent = node.parentElement;
      if (!parent || (parent.childNodes?.length || 0) <= 1) return false;
      if (parent.closest?.('.bg-sidebar, .surface-composer, [data-testid="user-input-step"], [data-testid="agent-response"]')) return false;
      if (document.querySelector('[data-testid="user-input-step"], [data-testid="agent-response"]')) return false;

      const textParts = [...(parent.childNodes || [])].filter(child => child.nodeType === 3);
      if (textParts.length < 2) return false;

      const fullOriginal = [...(parent.childNodes || [])].map(child => {
        if (child.nodeType === 3) {
          const entry = originals.get(child);
          return entry && child.nodeValue === entry.last ? entry.original : child.nodeValue;
        }
        return child.textContent || '';
      }).join('').replaceAll('\u2019', "'").trim();

      const matchedRule = homeGreetingRules.find(r => r.re.test(fullOriginal));
      if (!matchedRule) return false;

      const entry = originals.get(node);
      const original = entry && node.nodeValue === entry.last ? entry.original : node.nodeValue;
      const trimmed = original.trim();
      const firstText = textParts[0];
      const lastText = textParts[textParts.length - 1];

      for (const pat of splitGreetingPatterns) {
        if (node === firstText && trimmed === pat.prefix) {
          if (node.nodeValue !== pat.zhPrefix) node.nodeValue = pat.zhPrefix;
          originals.set(node, { original, last: pat.zhPrefix, split: true });
          markTranslated(parent);
          return true;
        }
        if (node === lastText && pat.suffixRe.test(trimmed)) {
          if (node.nodeValue !== pat.zhSuffix) node.nodeValue = pat.zhSuffix;
          originals.set(node, { original, last: pat.zhSuffix, split: true });
          markTranslated(parent);
          return true;
        }
      }
      return false;
    }

    function restoreExcludedTree(root) {
      if (!originals.size && !attrs.size) return;
      if (root?.nodeType === 3) {
        if (originals.has(root)) textNode(root);
        return;
      }
      if (root?.nodeType === 1 && !translatedSubtrees.has(root)) return;
      const stack = [root];
      while (stack.length) {
        const cur = stack.pop();
        if (!cur) continue;
        if (cur.nodeType === 3) {
          if (originals.has(cur)) textNode(cur);
          continue;
        }
        if (cur.nodeType === 1) {
          if (!translatedSubtrees.has(cur)) continue;
          if (attrs.has(cur)) attributes(cur);
        }
        const children = cur.childNodes;
        if (children && typeof children.length === 'number') {
          for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
        }
      }
    }

    function textNode(node, fastWalk = false, skipSidebarAndHome = false) {
      const parent = node.parentElement;
      if (!parent) return;
      if (!fastWalk && parent.closest?.(pluginExcluded)) return;
      const entry = originals.get(node);
      const current = node.nodeValue;
      const original = entry && current === entry.last ? entry.original : current;
      const trimmed = original.trim();
      if (!trimmed && !entry) return;
      if (!entry && !/[A-Za-z]/.test(trimmed)) return;
      const inExcluded = fastWalk
        ? (parent.tagName === 'TEXTAREA' || parent.tagName === 'INPUT')
        : Boolean(parent.closest(excluded));
      if ((!skipSidebarAndHome && isSidebarConversationTitle(parent)) || (inExcluded && !canTranslateResponseMenu(parent, trimmed))) {
        restoreText(node);
        return;
      }
      if (!inExcluded && (splitText(node) || projectDeleteDescription(node) || splitHomeGreeting(node))) return;
      const blockedByScope = (menuOnlyLabels.has(trimmed) && !parent.closest(menuContext))
        || (controlOnlyLabels.has(trimmed) && !parent.closest(controlContext));
      const hit = blockedByScope ? null : domTranslation(trimmed, parent, undefined, skipSidebarAndHome);
      if (hit == null) {
        if (entry && current === entry.last && current !== original) node.nodeValue = original;
        originals.delete(node);
        return;
      }
      const translated = original.replace(trimmed, () => hit);
      if (current !== translated) node.nodeValue = translated;
      originals.set(node, { original, last: translated });
      markTranslated(parent);
    }

    function attributes(elNode) {
      if (elNode.closest?.(pluginExcluded)) return;
      let rec = attrs.get(elNode);
      if (!rec) {
        let hasAny = false;
        for (const name of localizedAttributes) {
          if (elNode.getAttribute?.(name) != null || elNode.hasAttribute?.('data-agy-original-' + name)) {
            hasAny = true;
            break;
          }
        }
        if (!hasAny) return;
      }
      const titleExcluded = isSidebarConversationTitle(elNode);
      const inExcluded = elNode.closest?.(attrExcluded);
      for (const name of localizedAttributes) {
        const key = 'data-agy-original-' + name;
        const current = elNode.getAttribute(name);
        if (current == null) {
          if (elNode.hasAttribute?.(key)) elNode.removeAttribute?.(key);
          if (rec) delete rec[name];
          continue;
        }
        const saved = rec?.[name];
        const hasKey = Boolean(elNode.hasAttribute?.(key));
        const original = saved && current === saved.last ? saved.original : (!saved && hasKey ? elNode.getAttribute(key) : current);
        if (titleExcluded || (inExcluded && !canTranslateResponseMenu(elNode, original.trim()))) {
          if (saved || hasKey) restoreAttribute(elNode, name, saved);
          if (rec) delete rec[name];
          continue;
        }
        const origTrimmed = original.trim();
        const blockedByScope = (menuOnlyLabels.has(origTrimmed) && !elNode.closest?.(menuContext))
          || (controlOnlyLabels.has(origTrimmed) && !elNode.closest?.(controlContext));
        const hit = blockedByScope ? null : domTranslation(original, elNode, name);
        if (hit == null) {
          if (saved && current === saved.last && current !== original) elNode.setAttribute?.(name, original);
          else if (!saved && hasKey && current !== original) elNode.setAttribute?.(name, original);
          if (hasKey) elNode.removeAttribute?.(key);
          if (rec) delete rec[name];
          continue;
        }
        if (elNode.getAttribute(key) !== original) elNode.setAttribute?.(key, original);
        if (current !== hit) elNode.setAttribute?.(name, hit);
        if (!rec) { rec = {}; attrs.set(elNode, rec); }
        rec[name] = { original, last: hit };
        markTranslated(elNode);
      }
      if (rec && !Object.keys(rec).length) attrs.delete(elNode);
    }

    function scanResponsePopups(container) {
      for (const popup of container.querySelectorAll?.(nativeMenuPopup) || []) {
        if (popup.matches?.(menuRoles)) { scan(popup); continue; }
        for (const menu of popup.querySelectorAll?.(menuRoles) || []) {
          if (!menu.parentElement?.closest?.(menuRoles)) scan(menu);
        }
      }
    }

    const deferredMainRoots = new Set();
    const deferredSidePanelRoots = new Set();
    let knownMarkdownNodes = new WeakSet();
    let deferredTimer = 0;
    let deferredRaf = 0;
    let pruneTimer = 0;
    let activeDeferred = null;

    const scheduleFrame = fn => (typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(fn)
      : setTimeout(fn, 16));
    const cancelFrame = id => {
      if (!id) return;
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
      else clearTimeout(id);
    };

    function cancelDeferredWork() {
      if (deferredTimer) {
        clearTimeout(deferredTimer);
        deferredTimer = 0;
      }
      if (deferredRaf) {
        cancelFrame(deferredRaf);
        deferredRaf = 0;
      }
      if (pruneTimer) {
        clearTimeout(pruneTimer);
        pruneTimer = 0;
      }
      deferredMainRoots.clear();
      deferredSidePanelRoots.clear();
      activeDeferred = null;
    }

    function schedulePruneDisconnected() {
      if (disposed || pruneTimer || (!originals.size && !attrs.size)) return;
      if (Date.now() - lastPruneAt < 3000) return;
      pruneTimer = setTimeout(() => {
        pruneTimer = 0;
        if (!disposed) pruneDisconnected(false);
      }, 320);
    }

    function enqueueDeferredMainRoot(node) {
      if (disposed || !enabled || !node || hasExternalChineseLocalizer()) return;
      if (node.nodeType !== 1 && node.nodeType !== 3 && node.nodeType !== 9) return;
      if (inPluginRoot(node) || inCodeViewer(node)) return;
      if (deferredMainRoots.has(node)) return;
      for (let p = node.parentNode || node.parentElement; p; p = p.parentNode || p.parentElement) {
        if (deferredMainRoots.has(p)) return;
      }
      deferredMainRoots.add(node);
      if (!deferredRaf && !activeDeferred) {
        deferredRaf = scheduleFrame(flushDeferredSlice);
      }
    }

    function enqueueDeferredSidePanelRoot(node) {
      if (disposed || !enabled || !node || hasExternalChineseLocalizer()) return;
      if (node.nodeType !== 1 && node.nodeType !== 3 && node.nodeType !== 9) return;
      if (inPluginRoot(node) || inCodeViewer(node)) return;
      if (deferredSidePanelRoots.has(node)) return;
      for (let p = node.parentNode || node.parentElement; p; p = p.parentNode || p.parentElement) {
        if (deferredSidePanelRoots.has(p)) return;
      }
      deferredSidePanelRoots.add(node);
      if (!deferredTimer && !deferredRaf && !activeDeferred) {
        deferredTimer = setTimeout(() => {
          deferredTimer = 0;
          flushDeferredSlice();
        }, 140);
      }
    }

    function createWalkState(root, allowSidePanel, allowMainChat, opts) {
      const editableAttrTargets = [];
      const responseBodyTargets = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | (NodeFilter.SHOW_ELEMENT || 0), {
        acceptNode(node) {
          if (node.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
          if (node.matches?.(pluginExcluded)) return NodeFilter.FILTER_REJECT;
          if (node.matches?.(codeViewerFastSkip)) return NodeFilter.FILTER_REJECT;
          if (!allowSidePanel && node !== root && node.matches?.(sidePanelBodySel)) {
            enqueueDeferredSidePanelRoot(node);
            return NodeFilter.FILTER_REJECT;
          }
          if (!allowMainChat && node !== root && node.matches?.(mainChatBodySel)) {
            enqueueDeferredMainRoot(node);
            return NodeFilter.FILTER_REJECT;
          }
          if (node.matches(hardAttrExcluded)) return NodeFilter.FILTER_REJECT;
          if (node.matches(responseBody)) {
            responseBodyTargets.push(node);
            return NodeFilter.FILTER_REJECT;
          }
          if (node.matches('[contenteditable]')) {
            if (node.matches('[placeholder],[title],[aria-label]')) editableAttrTargets.push(node);
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      return {
        root,
        walker,
        editableAttrTargets,
        responseBodyTargets,
        scanResponsePopups: Boolean(opts?.scanResponsePopups),
        skipSidebarAndHome: Boolean(opts?.skipSidebarAndHome),
        allowMainChat: Boolean(allowMainChat)
      };
    }

    function prepareScanRoot(root, opts) {
      if (disposed || !enabled || !root || hasExternalChineseLocalizer()) return null;
      if (root.nodeType === 3) { textNode(root); return null; }
      if (root.nodeType !== 1 && root.nodeType !== 9) return null;
      if (root.nodeType === 1 && root.closest?.(pluginExcluded)) return null;
      const allowSidePanel = Boolean(opts?.allowSidePanelBody);
      const allowMainChat = Boolean(opts?.allowMainChatBody);
      const inMain = allowMainChat || inMainChatBody(root);
      const inSide = allowSidePanel || inSidePanelBody(root);
      const skipSidebarAndHome = Boolean(opts?.skipSidebarAndHome || inMain || inSide);
      if (root.nodeType === 1) {
        if (root.closest?.(codeViewerFastSkip)) {
          if (attrs.has(root)) attributes(root);
          if (translatedSubtrees.has(root)) restoreExcludedTree(root);
          return null;
        }
        if (!allowSidePanel && root.matches?.(sidePanelBodySel)) {
          enqueueDeferredSidePanelRoot(root);
          return null;
        }
        if (!allowMainChat && root.matches?.(mainChatBodySel)) {
          enqueueDeferredMainRoot(root);
          return null;
        }
        if (root.closest(excluded)) {
          if (root.closest(hardAttrExcluded) || root.closest('[contenteditable],textarea,input')) {
            if (attrs.has(root)) attributes(root);
            if (translatedSubtrees.has(root)) restoreExcludedTree(root);
            return null;
          }
          attributes(root);
          if (translatedSubtrees.has(root)) restoreExcludedTree(root);
          if (root.closest(nativeMenuPopup)) {
            if (!root.closest(menuRoles)) {
              for (const menu of root.querySelectorAll?.(menuRoles) || []) {
                if (!menu.parentElement?.closest?.(menuRoles)) scan(menu, opts);
              }
              return null;
            }
          } else {
            if ((typeof root.childElementCount === 'number' && root.childElementCount === 0)
              || proseNoMenuTags.has(String(root.tagName || '').toUpperCase())) {
              return null;
            }
            if (opts?.scanResponsePopups) scanResponsePopups(root);
            return null;
          }
        } else {
          attributes(root);
        }
      }
      return createWalkState(root, allowSidePanel, inMain, { ...opts, skipSidebarAndHome });
    }

    function finishWalkState(ws) {
      for (const body of ws.responseBodyTargets) {
        restoreExcludedTree(body);
        if (ws.scanResponsePopups) scanResponsePopups(body);
      }
      for (const elNode of ws.editableAttrTargets) attributes(elNode);
      if (!NodeFilter.SHOW_ELEMENT) {
        for (const elNode of ws.root.querySelectorAll?.('[placeholder],[title],[aria-label]') || []) attributes(elNode);
      }
    }

    function flushDeferredSlice() {
      deferredRaf = 0;
      if (disposed || !enabled || hasExternalChineseLocalizer()) {
        cancelDeferredWork();
        return;
      }
      if (document.documentElement?.dataset?.aglgTransitioning === '1') {
        if (!deferredTimer && (activeDeferred || deferredMainRoots.size > 0 || deferredSidePanelRoots.size > 0)) {
          deferredTimer = setTimeout(() => {
            deferredTimer = 0;
            if (!disposed && !deferredRaf) flushDeferredSlice();
          }, 160);
        }
        return;
      }
      const sliceStart = performance.now();
      let steps = 0;
      while (activeDeferred || deferredMainRoots.size > 0 || deferredSidePanelRoots.size > 0) {
        if (!activeDeferred) {
          const fromMain = deferredMainRoots.size > 0;
          const queue = fromMain ? deferredMainRoots : deferredSidePanelRoots;
          const next = queue.values().next().value;
          queue.delete(next);
          if (!next || !next.isConnected || inPluginRoot(next) || inCodeViewer(next)) continue;
          activeDeferred = prepareScanRoot(next, fromMain ? { allowMainChatBody: true } : { allowSidePanelBody: true });
          if (!activeDeferred) continue;
        }
        if (!activeDeferred.root.isConnected) {
          activeDeferred = null;
          continue;
        }
        const budgetMs = activeDeferred.allowMainChat ? 5 : 4;
        const skipSidebarAndHome = activeDeferred.skipSidebarAndHome;
        let node;
        let yielded = false;
        while ((node = activeDeferred.walker.nextNode())) {
          if (!NodeFilter.SHOW_ELEMENT || node.nodeType === 3) textNode(node, true, skipSidebarAndHome);
          else if (node.matches?.('[placeholder],[title],[aria-label]')) attributes(node);
          steps += 1;
          if ((steps & 47) === 0 && (performance.now() - sliceStart) >= budgetMs) {
            yielded = true;
            break;
          }
        }
        if (yielded) {
          deferredRaf = scheduleFrame(flushDeferredSlice);
          return;
        }
        const finished = activeDeferred;
        activeDeferred = null;
        finishWalkState(finished);
      }
    }

    function scan(root, opts) {
      const ws = prepareScanRoot(root, opts);
      if (!ws) return;
      let node;
      while ((node = ws.walker.nextNode())) {
        if (!NodeFilter.SHOW_ELEMENT || node.nodeType === 3) textNode(node, true, ws.skipSidebarAndHome);
        else if (node.matches?.('[placeholder],[title],[aria-label]')) attributes(node);
      }
      finishWalkState(ws);
    }

    const inPluginRoot = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(pluginExcluded));
    };

    const inResponseMarkdown = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      if (!elNode) return false;
      if (knownMarkdownNodes.has(elNode)) return true;
      if (elNode.closest?.(responseBody)) {
        knownMarkdownNodes.add(elNode);
        return true;
      }
      return false;
    };

    const inCodeViewer = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(codeViewerFastSkip));
    };

    const inSidePanelBody = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(sidePanelBodySel));
    };

    const inMainChatBody = node => {
      const elNode = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(elNode?.closest?.(mainChatBodySel));
    };

    const observerOpts = {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...localizedAttributes, 'href', 'translate', 'data-testid', 'role']
    };

    const observer = new MutationObserver(records => {
      if (disposed || !enabled || hasExternalChineseLocalizer()) return;
      let removedAny = false;
      const added = new Set();
      for (const record of records) {
        if (inPluginRoot(record.target)) continue;
        if (inCodeViewer(record.target)) {
          if (record.type === 'childList') {
            if (record.removedNodes?.length) removedAny = true;
            if (!translatedSubtrees.has(record.target)) continue;
          } else if (record.type === 'characterData') {
            if (!originals.has(record.target)) continue;
          } else if (record.type === 'attributes') {
            if (!attrs.has(record.target)) continue;
          }
        }
        if (inSidePanelBody(record.target)) {
          if (record.type === 'childList') {
            for (const node of record.addedNodes || []) {
              if (!inPluginRoot(node) && !inCodeViewer(node)) enqueueDeferredSidePanelRoot(node);
            }
            if (record.removedNodes?.length) removedAny = true;
            continue;
          }
          if (record.type === 'characterData' || record.type === 'attributes') {
            enqueueDeferredSidePanelRoot(record.target);
            continue;
          }
        }
        if (record.type === 'childList' && inResponseMarkdown(record.target)) {
          for (const node of record.addedNodes || []) {
            if (inPluginRoot(node)) continue;
            if (node.nodeType === 3 && !translatedSubtrees.has(node)) continue;
            if (node.nodeType === 1) {
              const tag = String(node.tagName || '').toUpperCase();
              const isPlainProse = proseNoMenuTags.has(tag) || tag === 'CODE' || tag === 'PRE';
              if (isPlainProse && !translatedSubtrees.has(node) && !node.matches?.(`${nativeMenuPopup},${menuRoles}`)) {
                continue;
              }
            }
            added.add(node);
          }
          if (record.removedNodes?.length) removedAny = true;
          continue;
        }
        const inMainTarget = record.type === 'childList' && inMainChatBody(record.target);
        for (const node of record.addedNodes || []) {
          if (inPluginRoot(node) || inCodeViewer(node)) continue;
          if (node.nodeType === 1 && node.matches?.(sidePanelBodySel)) {
            enqueueDeferredSidePanelRoot(node);
            continue;
          }
          if (
            node.nodeType === 1
            && !node.matches?.(`${nativeMenuPopup},${menuRoles}`)
            && (
              node.matches?.(mainChatBodySel)
              || (inMainTarget && (node.childElementCount > 4 || node.matches?.(mainChatBulkSel)))
            )
          ) {
            enqueueDeferredMainRoot(node);
            continue;
          }
          added.add(node);
        }
        if (record.removedNodes?.length) removedAny = true;
      }
      const coveredByAncestor = node => {
        for (let parent = node?.parentNode || node?.parentElement; parent; parent = parent.parentNode || parent.parentElement) {
          if (added.has(parent)) return true;
        }
        return false;
      };
      const batchMainDefer = added.size > 6;
      const isUiTransitioningNow = document.documentElement?.dataset?.aglgTransitioning === '1';
      for (const node of added) {
        if (coveredByAncestor(node)) continue;
        if (
          (isUiTransitioningNow && (node.nodeType !== 1 || !node.matches?.(`${nativeMenuPopup},${menuRoles}`)))
          || (
            batchMainDefer
            && inMainChatBody(node)
            && (node.nodeType !== 1 || !node.matches?.(`${nativeMenuPopup},${menuRoles}`))
          )
        ) {
          enqueueDeferredMainRoot(node);
          continue;
        }
        scan(node);
      }
      if (isUiTransitioningNow) {
        if (removedAny) schedulePruneDisconnected();
        return;
      }
      const scannedAttrTargets = new Set();
      for (const record of records) {
        const target = record.target;
        if (inPluginRoot(target) || inSidePanelBody(target)) continue;
        if (inCodeViewer(target)) {
          if (record.type === 'characterData' && !originals.has(target)) continue;
          if (record.type === 'attributes' && !attrs.has(target)) continue;
          if (record.type === 'childList') continue;
        }
        if (record.type === 'characterData') {
          if (inResponseMarkdown(target) && !originals.has(target)) continue;
          if (added.has(target) || coveredByAncestor(target) || originals.get(target)?.last === target.nodeValue) continue;
          textNode(target);
        } else if (record.type === 'attributes') {
          if (added.has(target) || coveredByAncestor(target)) continue;
          const name = record.attributeName;
          if (name && !localizedAttributes.includes(name)) {
            if (scannedAttrTargets.has(target)) continue;
            if (name === 'href' && target.tagName !== 'A') continue;
            scannedAttrTargets.add(target);
            scan(target);
            continue;
          }
          if (name && attrs.get(target)?.[name]?.last === target.getAttribute(name)) continue;
          attributes(target);
        }
      }
      if (removedAny) schedulePruneDisconnected();
    });

    function ensureObserving(want) {
      if (want && !disposed && !observing) {
        observer.observe(document, observerOpts);
        observing = true;
      } else if (!want && observing) {
        observer.disconnect();
        observing = false;
      }
    }

    function restoreAllTracked() {
      for (const [node, v] of originals) {
        if (node.isConnected && node.nodeValue === v.last) node.nodeValue = v.original;
      }
      for (const [elNode, rec] of attrs) {
        for (const name of localizedAttributes) {
          const attr = 'data-agy-original-' + name;
          const saved = rec?.[name];
          if (elNode.hasAttribute?.(attr)) {
            if (!saved || elNode.getAttribute(name) === saved.last) elNode.setAttribute(name, saved?.original ?? elNode.getAttribute(attr));
            elNode.removeAttribute(attr);
          }
        }
      }
      originals.clear();
      attrs.clear();
      translatedSubtrees = new WeakSet();
    }

    function originalText(target) {
      if (!target || target.nodeType === 8) return '';
      if (target.nodeType === 3) {
        const entry = originals.get(target);
        return entry && target.nodeValue === entry.last ? entry.original : String(target.nodeValue || '');
      }
      const children = target.childNodes;
      if (children && typeof children.length === 'number' && children.length > 0) {
        let out = '';
        for (let i = 0; i < children.length; i++) out += originalText(children[i]);
        return out;
      }
      return String(target.textContent || '');
    }

    function rescan() {
      if (disposed) return;
      cancelDeferredWork();
      translationCache.clear();
      knownMarkdownNodes = new WeakSet();
      if (!enabled || hasExternalChineseLocalizer()) {
        ensureObserving(false);
        if (originals.size || attrs.size) restoreAllTracked();
        return;
      }
      scan(document.body || document, { scanResponsePopups: true });
      ensureObserving(true);
    }

    function setEnabled(next) {
      const want = Boolean(next);
      if (disposed) return;
      if (initialized && enabled === want) return;
      initialized = true;
      enabled = want;
      rescan();
    }

    function kickDeferred() {
      if (disposed || !enabled || hasExternalChineseLocalizer()) return;
      if (document.documentElement?.dataset?.aglgTransitioning === '1') return;
      if (!activeDeferred && deferredMainRoots.size === 0 && deferredSidePanelRoots.size === 0) return;
      if (deferredTimer) {
        clearTimeout(deferredTimer);
        deferredTimer = 0;
      }
      if (!deferredRaf) {
        deferredRaf = scheduleFrame(flushDeferredSlice);
      }
    }

    function scanNode(node) {
      if (disposed || !enabled || hasExternalChineseLocalizer() || !node || !node.isConnected) return;
      scan(node, { allowMainChatBody: true });
    }

    function dispose() {
      disposed = true;
      enabled = false;
      cancelDeferredWork();
      ensureObserving(false);
      restoreAllTracked();
      translationCache.clear();
      knownMarkdownNodes = new WeakSet();
      if (globalThis.__aglgI18n?.dispose === dispose) {
        delete globalThis.__aglgI18n;
      }
    }

    globalThis.__aglgI18n = {
      setEnabled,
      rescan,
      kickDeferred,
      scanNode,
      dispose,
      originalText,
      get enabled() { return enabled; }
    };
  })();
  /* === AGLG_I18N_END === */

