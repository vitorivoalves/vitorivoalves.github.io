/* Simulador de linha de comando Cisco IOS para laboratórios. Roda no navegador.
   Cobre um subconjunto pequeno e conhecido de comandos; não substitui o Packet Tracer nem equipamento real. */
(function () {
  'use strict';

  /* ---------- modelo de dispositivo ---------- */
  var LONG = { g: 'GigabitEthernet', f: 'FastEthernet', s: 'Serial', gi: 'GigabitEthernet', gig: 'GigabitEthernet', gigabitethernet: 'GigabitEthernet', fa: 'FastEthernet', fas: 'FastEthernet', fastethernet: 'FastEthernet', se: 'Serial', ser: 'Serial', serial: 'Serial', lo: 'Loopback', loopback: 'Loopback', vl: 'Vlan', vlan: 'Vlan', et: 'Ethernet', ethernet: 'Ethernet', te: 'TenGigabitEthernet', tengigabitethernet: 'TenGigabitEthernet' };
  var SHORT = { GigabitEthernet: 'Gi', FastEthernet: 'Fa', Serial: 'Se', Loopback: 'Lo', Vlan: 'Vl', Ethernet: 'Et', TenGigabitEthernet: 'Te' };
  function normIf(s) {
    var m = /^([a-z]+)\s*([0-9].*)$/i.exec(String(s).trim()); if (!m) return null;
    var k = m[1].toLowerCase(), name = LONG[k]; if (!name) { for (var key in LONG) { if (key.indexOf(k) === 0 && k.length >= 2) { name = LONG[key]; break; } } }
    return name ? name + m[2] : null;
  }
  function ifShort(n) { var m = /^([A-Za-z]+)(.*)$/.exec(n); return (SHORT[m[1]] || m[1]) + m[2]; }
  function ipOk(s) { var p = String(s).split('.'); return p.length === 4 && p.every(function (x) { return /^\d{1,3}$/.test(x) && +x <= 255; }); }
  function maskOk(s, zero) { if (!ipOk(s)) return false; if (zero && s === '0.0.0.0') return true; var b = s.split('.').map(function (x) { return ('00000000' + (+x).toString(2)).slice(-8); }).join(''); return /^1+0*$/.test(b) && b.indexOf('1') === 0; }
  function maskLen(s) { return s.split('.').reduce(function (a, x) { return a + (+x).toString(2).replace(/0/g, '').length; }, 0); }
  function toInt(ip) { return ip.split('.').reduce(function (a, x) { return a * 256 + (+x); }, 0); }
  function fromInt(n) { return [Math.floor(n / 16777216) % 256, Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.'); }
  function netOf(ip, mask) { return fromInt((toInt(ip) & toInt(mask)) >>> 0); }
  function newDev(def) {
    var d = { name: def.name, kind: def.kind || 'router', host: def.name, ifs: {}, order: [], vlans: { 1: 'default' }, routes: [], ospf: {}, lines: { vty: {}, con: {} }, secret: null, enpw: null, svcenc: false, banner: null, domain: null, defgw: null, lookup: true };
    (def.ifaces || []).forEach(function (n) { n = normIf(n); d.order.push(n); d.ifs[n] = { shut: d.kind === 'router', mode: null, vlan: 1, allowed: 'all', native: 1 }; });
    d.mode = 'user'; d.ctx = null; d.hist = [];
    return d;
  }
  function getIf(d, n, create) {
    var sm = /^(.*)\.(\d+)$/.exec(n);
    if (!d.ifs[n] && create && sm && d.ifs[sm[1]] && d.kind === 'router') { d.ifs[n] = { shut: false, virtual: true, sub: sm[1] }; d.order.push(n); }
    if (!d.ifs[n] && create && /^(Vlan|Loopback)/.test(n)) { d.ifs[n] = { shut: /^Vlan/.test(n) ? true : false, virtual: true }; d.order.push(n); } return d.ifs[n]; }

  /* ---------- tabela de comandos ---------- */
  // cada entrada: [modos, palavras, função]; palavras que começam com '<' são argumentos; '<*' consome o resto
  var T = [];
  function def(modes, words, fn, help) { T.push({ modes: modes.split(' '), w: words.split(' '), fn: fn, help: help || '' }); }
  var PR = 'priv', CF = 'config', CI = 'config-if', CL = 'config-line', CV = 'config-vlan', CR = 'config-router';
  var ALLCFG = [CF, CI, CL, CV, CR].join(' ');

  function err(s) { return s; }
  var INV = '% Invalid input detected at \'^\' marker.', INC = '% Incomplete command.';

  def('user priv', 'enable', function (d) { if (d.mode === 'user') { d.mode = 'priv'; } return ''; });
  def('priv', 'disable', function (d) { d.mode = 'user'; return ''; });
  def('priv', 'configure terminal', function (d) { d.mode = CF; return 'Enter configuration commands, one per line.  End with CNTL/Z.'; });
  def('priv', 'configure', function () { return INC; });
  def('user priv', 'exit', function (d, a, ctx) { return 'EXITLAB'; });
  def('priv', 'write memory', function () { return 'Building configuration...\n[OK]'; });
  def('priv', 'copy running-config startup-config', function () { return 'Destination filename [startup-config]?\nBuilding configuration...\n[OK]'; });
  def('priv', 'clock set <*', function () { return ''; });
  def('priv', 'terminal length <n>', function () { return ''; });
  def('priv', 'ping <ip>', function (d, a, ctx) { return ctx.ping(d, a[0]); });
  def('priv', 'show running-config', function (d) { return runCfg(d); });
  def('priv', 'show ip interface brief', function (d, a, ctx) { return ipBrief(d, ctx); });
  def('priv', 'show vlan brief', function (d) { return vlanBrief(d); });
  def('priv', 'show ip route', function (d, a, ctx) { return ipRoute(d, ctx); });
  def('priv', 'show interfaces trunk', function (d) { return trunkShow(d); });
  def('priv', 'show version', function (d) { return 'Cisco IOS Software (simulado) - ' + d.host + '\nSimulador didático: este equipamento não é real.'; });
  def('priv', 'show ip ospf', function (d) { var k = Object.keys(d.ospf); return k.length ? k.map(function (p) { return 'Routing Process "ospf ' + p + '"' + (d.ospf[p].rid ? ' with ID ' + d.ospf[p].rid : ''); }).join('\n') : ''; });
  def('priv', 'show interfaces <if> switchport', function (d, a) { return swShow(d, a[0]); });
  def('priv', 'show startup-config', function () { return 'startup-config is not present'; });
  def('priv', 'show vlan', function (d) { return vlanBrief(d); });
  def('priv', 'show ip interface <if>', function (d, a) { return 'Use "show ip interface brief" neste simulador.'; });

  def(CF, 'hostname <h>', function (d, a) { if (!/^[A-Za-z][\w-]{0,62}$/.test(a[0])) return INV; d.host = a[0]; return ''; });
  def(CF, 'no hostname', function (d) { d.host = 'Router'; return ''; });
  def(CF, 'interface range <*', function (d, a) {
    var s = a.join(' ').replace(/\s*-\s*/g, '-'), parts = s.split(/\s*,\s*/), list = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^([a-zA-Z]+)\s*(\d+(?:\/\d+)*)\/(\d+)(?:-(?:[a-zA-Z]*\s*)?(?:(?:\d+\/)*)(\d+))?$/.exec(parts[i].trim());
      if (!m) return INV;
      var from = +m[3], to = m[4] != null ? +m[4] : from, pre = normIf(m[1] + m[2] + '/0'); if (!pre) return INV; pre = pre.replace(/0$/, '');
      pre = pre.slice(0, pre.lastIndexOf('/') + 1);
      for (var n = from; n <= to; n++) { var nm = pre + n; if (!d.ifs[nm]) return '% Invalid range: ' + nm; list.push(nm); }
    }
    d.mode = CI; d.ctx = list; return '';
  });
  def(CF, 'interface <if>', function (d, a) {
    var n = normIf(a[0]); if (!n) return INV;
    if (!getIf(d, n, true)) return INV;
    d.mode = CI; d.ctx = [n]; return '';
  });
  def(CF, 'vlan <n>', function (d, a) { var v = +a[0]; if (!/^\d+$/.test(a[0]) || v < 1 || v > 4094) return INV; if (!d.vlans[v]) d.vlans[v] = 'VLAN' + ('0000' + v).slice(-4); d.mode = CV; d.ctx = v; return ''; });
  def(CF, 'no vlan <n>', function (d, a) { var v = +a[0]; if (v === 1) return '% Default VLAN 1 may not be deleted.'; delete d.vlans[v]; return ''; });
  def(CF, 'ip route <net> <mask> <nh>', function (d, a) {
    if (!ipOk(a[0]) || !maskOk(a[1], true)) return INV; if (!ipOk(a[2]) && !normIf(a[2])) return INV;
    if (ipOk(a[2]) === false) { a[2] = normIf(a[2]); }
    d.routes = d.routes.filter(function (r) { return !(r.net === a[0] && r.mask === a[1] && r.nh === a[2]); }); d.routes.push({ net: a[0], mask: a[1], nh: a[2] }); return '';
  });
  def(CF, 'no ip route <net> <mask> <nh>', function (d, a) { d.routes = d.routes.filter(function (r) { return !(r.net === a[0] && r.mask === a[1] && r.nh === a[2]); }); return ''; });
  def(CF, 'router ospf <n>', function (d, a) { if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 65535) return INV; if (!d.ospf[a[0]]) d.ospf[a[0]] = { nets: [], passive: [], rid: null }; d.mode = CR; d.ctx = a[0]; return ''; });
  def(CF, 'enable secret <p>', function (d, a) { d.secret = a[0]; return ''; });
  def(CF, 'enable password <p>', function (d, a) { d.enpw = a[0]; return ''; });
  def(CF, 'service password-encryption', function (d) { d.svcenc = true; return ''; });
  def(CF, 'no service password-encryption', function (d) { d.svcenc = false; return ''; });
  def(CF, 'banner motd <*', function (d, a) { var t = a.join(' '), dl = t.charAt(0), e = t.lastIndexOf(dl); if (e <= 0) return INV; d.banner = t.slice(1, e); return ''; });
  def(CF, 'ip domain-name <n>', function (d, a) { d.domain = a[0]; return ''; });
  def(CF, 'ip domain name <n>', function (d, a) { d.domain = a[0]; return ''; });
  def(CF, 'no ip domain-lookup', function (d) { d.lookup = false; return ''; });
  def(CF, 'ip default-gateway <ip>', function (d, a) { if (!ipOk(a[0])) return INV; d.defgw = a[0]; return ''; });
  def(CF, 'ip routing', function () { return ''; });
  def(CF, 'line vty <a> <b>', function (d, a) { if (!/^\d+$/.test(a[0]) || !/^\d+$/.test(a[1])) return INV; d.mode = CL; d.ctx = 'vty'; return ''; });
  def(CF, 'line console <n>', function (d) { d.mode = CL; d.ctx = 'con'; return ''; });
  def(CF, 'username <u> secret <p>', function (d, a) { d.users = d.users || {}; d.users[a[0]] = true; return ''; });
  def(CF, 'username <u> privilege <l> secret <p>', function (d, a) { d.users = d.users || {}; d.users[a[0]] = true; return ''; });
  def(CF, 'crypto key generate rsa', function (d) { if (!d.domain) return '% Please define a domain-name first.'; d.rsa = true; return 'The name for the keys will be: ' + d.host + '.' + d.domain + '\n% The key modulus size is 512 bits (simulado)'; });
  def(CF, 'ip ssh version <n>', function (d, a) { d.sshv = a[0]; return ''; });

  function eachIf(d, fn) { (d.ctx || []).forEach(function (n) { fn(d.ifs[n], n); }); }
  def(CI, 'ip address <ip> <mask>', function (d, a) {
    if (!ipOk(a[0]) || !maskOk(a[1])) return INV;
    var n = d.ctx[0]; if (d.ctx.length > 1) return INV;
    d.ifs[n].ip = a[0]; d.ifs[n].mask = a[1]; return '';
  });
  def(CI, 'no ip address', function (d) { eachIf(d, function (i) { delete i.ip; delete i.mask; }); return ''; });
  def(CI, 'shutdown', function (d) { eachIf(d, function (i) { i.shut = true; }); return ''; });
  def(CI, 'no shutdown', function (d) { eachIf(d, function (i) { i.shut = false; }); return ''; });
  def(CI, 'description <*', function (d, a) { eachIf(d, function (i) { i.desc = a.join(' '); }); return ''; });
  def(CI, 'encapsulation dot1q <n>', function (d, a) { if (!d.ctx[0] || !d.ifs[d.ctx[0]].sub) return INV; if (!/^\d+$/.test(a[0]) || +a[0] < 1 || +a[0] > 4094) return INV; d.ifs[d.ctx[0]].encap = +a[0]; return ''; });
  def(CI, 'duplex <x>', function () { return ''; });
  def(CI, 'speed <x>', function () { return ''; });
  def(CI, 'clock rate <n>', function () { return ''; });
  def(CI, 'switchport mode access', function (d) { if (d.kind !== 'switch') return INV; eachIf(d, function (i) { i.mode = 'access'; }); return ''; });
  def(CI, 'switchport mode trunk', function (d) { if (d.kind !== 'switch') return INV; eachIf(d, function (i) { i.mode = 'trunk'; }); return ''; });
  def(CI, 'switchport access vlan <n>', function (d, a) {
    if (d.kind !== 'switch') return INV; var v = +a[0]; if (!/^\d+$/.test(a[0]) || v < 1 || v > 4094) return INV;
    var out = ''; if (!d.vlans[v]) { d.vlans[v] = 'VLAN' + ('0000' + v).slice(-4); out = '% Access VLAN does not exist. Creating vlan ' + v; }
    eachIf(d, function (i) { i.vlan = v; }); return out;
  });
  def(CI, 'switchport trunk allowed vlan <l>', function (d, a) { if (!/^[\d,\-]+$/.test(a[0])) return INV; eachIf(d, function (i) { i.allowed = a[0]; }); return ''; });
  def(CI, 'switchport trunk allowed vlan add <l>', function (d, a) { eachIf(d, function (i) { i.allowed = (i.allowed === 'all' ? '' : i.allowed + ',') + a[0]; }); return ''; });
  def(CI, 'switchport trunk native vlan <n>', function (d, a) { eachIf(d, function (i) { i.native = +a[0]; }); return ''; });
  def(CI, 'switchport port-security', function () { return ''; });
  def(CV, 'name <n>', function (d, a) { d.vlans[d.ctx] = a[0]; return ''; });
  def(CL, 'password <p>', function (d, a) { d.lines[d.ctx].pw = a[0]; return ''; });
  def(CL, 'login', function (d) { d.lines[d.ctx].login = 'login'; return ''; });
  def(CL, 'login local', function (d) { d.lines[d.ctx].login = 'local'; return ''; });
  def(CL, 'transport input <x>', function (d, a) { if (['ssh', 'telnet', 'all', 'none'].indexOf(a[0]) < 0) return INV; d.lines[d.ctx].transport = a[0]; return ''; });
  def(CL, 'exec-timeout <m> <s>', function () { return ''; });
  def(CL, 'logging synchronous', function () { return ''; });
  def(CR, 'network <net> <wc> area <n>', function (d, a) {
    if (!ipOk(a[0]) || !ipOk(a[1])) return INV; var o = d.ospf[d.ctx];
    o.nets = o.nets.filter(function (x) { return !(x.net === a[0] && x.wc === a[1]); }); o.nets.push({ net: a[0], wc: a[1], area: a[2] }); return '';
  });
  def(CR, 'router-id <ip>', function (d, a) { if (!ipOk(a[0])) return INV; d.ospf[d.ctx].rid = a[0]; return ''; });
  def(CR, 'passive-interface <if>', function (d, a) { var n = normIf(a[0]); if (!n) return INV; d.ospf[d.ctx].passive.push(n); return ''; });
  def(CR, 'default-information originate', function () { return ''; });

  def(ALLCFG, 'end', function (d) { d.mode = PR; d.ctx = null; return ''; });
  def(ALLCFG, 'exit', function (d) { if (d.mode === CF) d.mode = PR; else { d.mode = CF; } d.ctx = null; return ''; });
  def(ALLCFG, 'do <*', function () { return 'DO'; });
  def(ALLCFG, 'interface <if>', function (d, a) { var n = normIf(a[0]); if (!n || !getIf(d, n, true)) return INV; d.mode = CI; d.ctx = [n]; return ''; });
  def(ALLCFG, 'interface range <*', function () { return 'REDIR'; });

  /* ---------- saídas de show ---------- */
  function runCfg(d) {
    var o = ['Building configuration...', '', 'Current configuration : simulada', '!', 'hostname ' + d.host, '!'];
    if (d.secret) o.push('enable secret 5 $1$simulado$hash');
    if (d.enpw) o.push('enable password ' + (d.svcenc ? '7 0822455D0A16' : d.enpw));
    if (!d.lookup) o.push('no ip domain-lookup'); if (d.domain) o.push('ip domain-name ' + d.domain);
    if (d.svcenc) o.push('service password-encryption');
    Object.keys(d.vlans).filter(function (v) { return +v !== 1; }).sort(function (a, b) { return a - b; }).forEach(function (v) { o.push('!', 'vlan ' + v, ' name ' + d.vlans[v]); });
    d.order.forEach(function (n) {
      var i = d.ifs[n]; o.push('!', 'interface ' + n); if (i.desc) o.push(' description ' + i.desc); if (i.encap) o.push(' encapsulation dot1q ' + i.encap);
      if (d.kind === 'switch' && !i.virtual) {
        if (i.mode) o.push(' switchport mode ' + i.mode);
        if (i.mode === 'access' && i.vlan !== 1) o.push(' switchport access vlan ' + i.vlan);
        if (i.mode === 'trunk') { if (i.allowed !== 'all') o.push(' switchport trunk allowed vlan ' + i.allowed); if (i.native !== 1) o.push(' switchport trunk native vlan ' + i.native); }
      }
      o.push(i.ip ? ' ip address ' + i.ip + ' ' + i.mask : ' no ip address'); if (i.shut) o.push(' shutdown');
    });
    Object.keys(d.ospf).forEach(function (p) { var s = d.ospf[p]; o.push('!', 'router ospf ' + p); if (s.rid) o.push(' router-id ' + s.rid); s.passive.forEach(function (x) { o.push(' passive-interface ' + x); }); s.nets.forEach(function (x) { o.push(' network ' + x.net + ' ' + x.wc + ' area ' + x.area); }); });
    if (d.defgw) o.push('!', 'ip default-gateway ' + d.defgw);
    d.routes.forEach(function (r) { o.push('ip route ' + r.net + ' ' + r.mask + ' ' + r.nh); });
    if (d.banner) o.push('!', 'banner motd ^C' + d.banner + '^C');
    ['con', 'vty'].forEach(function (k) { var l = d.lines[k]; if (l.pw || l.login || l.transport) { o.push('!', k === 'vty' ? 'line vty 0 4' : 'line con 0'); if (l.pw) o.push(' password ' + (d.svcenc ? '7 0822455D0A16' : l.pw)); if (l.login) o.push(l.login === 'local' ? ' login local' : ' login'); if (l.transport) o.push(' transport input ' + l.transport); } });
    o.push('!', 'end'); return o.join('\n');
  }
  function linkUp(d, n, ctx) {
    var i = d.ifs[n]; if (i.shut) return false; if (i.ext) return true; if (i.sub) return linkUp(d, i.sub, ctx); if (i.virtual) return true;
    var peer = ctx.peer(d.name, n); if (!peer) return false; if (peer[0].charAt(0) === '@') return true; var pd = ctx.devs[peer[0]], pi = pd && pd.ifs[peer[1]]; return !!(pi && !pi.shut);
  }
  function ipBrief(d, ctx) {
    var o = [pad('Interface', 27) + pad('IP-Address', 16) + pad('OK?', 4) + pad('Method', 7) + pad('Status', 22) + 'Protocol'];
    d.order.forEach(function (n) {
      var i = d.ifs[n], up = linkUp(d, n, ctx), st = i.shut ? 'administratively down' : (up ? 'up' : 'down'), pr = i.shut ? 'down' : (up ? 'up' : 'down');
      o.push(pad(n, 27) + pad(i.ip || 'unassigned', 16) + pad('YES', 4) + pad(i.ip ? 'manual' : 'unset', 7) + pad(st, 22) + pr);
    }); return o.join('\n');
  }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function vlanBrief(d) {
    var o = [pad('VLAN Name', 34) + pad('Status', 10) + 'Ports', pad('---- -------------------------------- --------- -------------------------------', 0)];
    Object.keys(d.vlans).sort(function (a, b) { return a - b; }).forEach(function (v) {
      var ports = d.order.filter(function (n) { var i = d.ifs[n]; return !i.virtual && (i.mode === 'access' || !i.mode) && i.vlan === +v; }).map(ifShort);
      o.push(pad(v, 5) + pad(d.vlans[v], 29) + pad('active', 10) + ports.join(', '));
    }); return o.join('\n');
  }
  function trunkShow(d) {
    var tr = d.order.filter(function (n) { return d.ifs[n].mode === 'trunk'; }); if (!tr.length) return '';
    var o = [pad('Port', 12) + pad('Mode', 6) + pad('Encapsulation', 15) + pad('Status', 13) + 'Native vlan'];
    tr.forEach(function (n) { o.push(pad(ifShort(n), 12) + pad('on', 6) + pad('802.1q', 15) + pad('trunking', 13) + d.ifs[n].native); });
    o.push('', pad('Port', 12) + 'Vlans allowed on trunk'); tr.forEach(function (n) { o.push(pad(ifShort(n), 12) + (d.ifs[n].allowed === 'all' ? '1-4094' : d.ifs[n].allowed)); });
    return o.join('\n');
  }
  function swShow(d, n) { n = normIf(n); var i = n && d.ifs[n]; if (!i || d.kind !== 'switch') return INV; return 'Name: ' + ifShort(n) + '\nSwitchport: Enabled\nAdministrative Mode: ' + (i.mode || 'dynamic auto') + '\nAccess Mode VLAN: ' + i.vlan + '\nTrunking Native Mode VLAN: ' + i.native + '\nTrunking VLANs Enabled: ' + (i.allowed === 'all' ? 'ALL' : i.allowed); }
  function ipRoute(d, ctx) {
    var o = ['Codes: C - connected, S - static, L - local, O - OSPF', 'Gateway of last resort is not set', ''], hasDef = d.routes.some(function (r) { return r.net === '0.0.0.0'; });
    d.order.forEach(function (n) { var i = d.ifs[n]; if (i.ip && linkUp(d, n, ctx)) { o.push('C    ' + netOf(i.ip, i.mask) + '/' + maskLen(i.mask) + ' is directly connected, ' + n, 'L    ' + i.ip + '/32 is directly connected, ' + n); } });
    d.routes.forEach(function (r) { o.push('S    ' + r.net + '/' + maskLen(r.mask) + (ipOk(r.nh) ? ' [1/0] via ' + r.nh : ' is directly connected, ' + r.nh)); });
    if (hasDef) o[1] = 'Gateway of last resort is set';
    return o.join('\n');
  }

  /* ---------- interpretador ---------- */
  function candidates(d, toks) {
    var out = [];
    T.forEach(function (e) {
      if (e.modes.indexOf(d.mode) < 0) return;
      var args = [], ok = true, exact = true;
      for (var i = 0; i < toks.length; i++) {
        var w = e.w[i]; if (w === undefined) { ok = false; break; }
        if (w.charAt(0) === '<') {
          if (w === '<*') { args = args.concat(toks.slice(i)); i = toks.length; break; }
          args.push(toks[i]); continue;
        }
        var t = toks[i].toLowerCase(); if (w.indexOf(t) !== 0) { ok = false; break; } if (w !== t) exact = false;
      }
      if (ok) out.push({ e: e, args: args, exact: exact, full: toks.length >= e.w.length || (e.w[toks.length] === '<*' && true) });
    });
    return out;
  }
  function exec(d, line, ctx, inDo) {
    var raw = line.replace(/^\s+/, '').replace(/\s+$/, ''); if (!raw) return '';
    if (raw.charAt(0) === '!' || raw.charAt(0) === '#') return '';
    var toks = raw.split(/\s+/);
    if (toks.length === 3 && /^int/i.test(toks[0]) && /^[a-z]+$/i.test(toks[1]) && /^\d[\d\/.]*$/.test(toks[2]) && !/^r/i.test(toks[1])) toks = [toks[0], toks[1] + toks[2]];
    if (d.mode !== 'user' && toks[0].toLowerCase() === 'no' && toks.length > 1) {
      /* mantém o "no" como palavra do comando */
    }
    var cs = candidates(d, toks).filter(function (c) { return c.e.w.length === toks.length || c.e.w[c.e.w.length - 1] === '<*' && toks.length >= c.e.w.length - 0; });
    if (!cs.length && !inDo && d.mode !== CF && d.mode !== PR && d.mode !== 'user') {
      // IOS aceita comandos de configuração global dentro de submodos
      var svm = d.mode, svx = d.ctx; d.mode = CF;
      var tryc = candidates(d, toks).filter(function (c) { return c.e.w.length === toks.length || c.e.w[c.e.w.length - 1] === '<*' && toks.length >= c.e.w.length; });
      if (tryc.length) { d.ctx = null; return exec(d, raw, ctx, true); }
      d.mode = svm; d.ctx = svx;
    }
    if (!cs.length) {
      var partial = candidates(d, toks);
      if (partial.length) return INC;
      // modo user não permite show privilegiado
      return INV;
    }
    var ex = cs.filter(function (c) { return c.exact; }); if (ex.length) cs = ex;
    var lit = {}; cs.forEach(function (c) { lit[c.e.w.join(' ')] = c; }); var keys = Object.keys(lit);
    if (keys.length > 1) {
      // mesma palavra literal em prefixos diferentes é ambíguo; preferir o mais específico (mais literais)
      cs.sort(function (a, b) { return b.e.w.filter(isLit).length - a.e.w.filter(isLit).length; });
      var top = cs[0].e.w.filter(isLit).length, same = cs.filter(function (c) { return c.e.w.filter(isLit).length === top; });
      if (same.length > 1 && !same.every(function (c) { return c.e.w.join(' ') === same[0].e.w.join(' '); })) return '% Ambiguous command:  "' + raw + '"';
      cs = same;
    }
    var c = cs[0], r = c.e.fn(d, c.args, ctx);
    if (r === 'DO') { var sv = d.mode, svc = d.ctx; d.mode = PR; var o = exec(d, toks.slice(1).join(' '), ctx, true); d.mode = sv; d.ctx = svc; return o; }
    if (r === 'REDIR') { d.mode = CF; return exec(d, raw, ctx); }
    return r;
  }
  function isLit(w) { return w.charAt(0) !== '<'; }
  function help(d, line) {
    var t = line.replace(/\?$/, ''), toks = t.split(/\s+/).filter(Boolean), trailing = /\s$/.test(t) || !t.length, prefix = trailing ? '' : (toks.pop() || '').toLowerCase(), out = {};
    T.forEach(function (e) {
      if (e.modes.indexOf(d.mode) < 0) return; var ok = true;
      for (var i = 0; i < toks.length; i++) { var w = e.w[i]; if (w === undefined) { ok = false; break; } if (w.charAt(0) === '<') continue; if (w.indexOf(toks[i].toLowerCase()) !== 0) { ok = false; break; } }
      if (!ok) return; var nx = e.w[toks.length]; if (nx === undefined) { out['<cr>'] = 1; return; }
      if (nx.charAt(0) === '<') { if (!prefix) out[nx.replace('<*', '<texto>').replace(/^<(.*)>$/, function (m, a) { return '<' + ({ ip: 'endereço IP', mask: 'máscara', n: 'número', if: 'interface', h: 'nome', p: 'senha', l: 'lista de VLANs', net: 'rede', wc: 'wildcard', nh: 'próximo salto', x: 'valor' }[a] || a) + '>'; })] = 1; return; }
      if (nx.indexOf(prefix) === 0) out[nx] = 1;
    });
    var k = Object.keys(out).sort(); return k.length ? k.map(function (x) { return '  ' + x; }).join('\n') : '% Unrecognized command';
  }
  function promptOf(d) {
    var h = d.host;
    return { user: h + '>', priv: h + '#', config: h + '(config)#', 'config-if': h + '(config-if)#', 'config-line': h + '(config-line)#', 'config-vlan': h + '(config-vlan)#', 'config-router': h + '(config-router)#' }[d.mode] || h + '#';
  }
  function modeBack(d) { /* exit de sub-modos */ }

  /* ---------- verificação das tarefas ---------- */
  function check(c, devs) {
    if (Array.isArray(c)) return c.every(function (x) { return check(x, devs); });
    var d = devs[c.dev]; if (!d) return false;
    var i = c.iface ? d.ifs[normIf(c.iface)] : null;
    switch (c.t) {
      case 'hostname': return d.host === c.v;
      case 'ip': return !!(i && i.ip === c.ip && i.mask === c.mask && (c.up === false || !i.shut));
      case 'encap': return !!(i && i.encap === c.vlan);
      case 'noshut': return !!(i && !i.shut);
      case 'desc': return !!(i && i.desc);
      case 'vlan': return d.vlans[c.id] !== undefined && (c.name == null || d.vlans[c.id] === c.name);
      case 'access': return !!(i && i.mode === 'access' && i.vlan === c.vlan);
      case 'trunk': return !!(i && i.mode === 'trunk' && (c.allowed == null || i.allowed === String(c.allowed)) && (c.native == null || i.native === c.native));
      case 'route': return d.routes.some(function (r) { return r.net === c.net && r.mask === c.mask && r.nh === (ipOk(c.nh) ? c.nh : normIf(c.nh)); });
      case 'ospf': return !!(d.ospf[c.pid] && d.ospf[c.pid].nets.some(function (x) { return x.net === c.net && x.wc === c.wc && x.area === String(c.area); }));
      case 'ospfrid': return !!(d.ospf[c.pid] && d.ospf[c.pid].rid === c.v);
      case 'passive': return !!(d.ospf[c.pid] && d.ospf[c.pid].passive.indexOf(normIf(c.iface)) >= 0);
      case 'secret': return !!d.secret;
      case 'svcenc': return d.svcenc === true;
      case 'banner': return !!d.banner;
      case 'defgw': return d.defgw === c.v;
      case 'domain': return d.domain === c.v;
      case 'rsa': return d.rsa === true;
      case 'line': { var l = d.lines[c.line]; return !!(l && (c.password ? !!l.pw : true) && (c.login ? !!l.login : true) && (c.transport ? l.transport === c.transport : true)); }
      case 'user': return !!(d.users && d.users[c.v]);
      default: return false;
    }
  }

  /* ---------- interface do laboratório ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

  function mount(host, lab, state, hooks) {
    var devs = {}, links = {}, cur = null, helped = false, shown = {};
    function build() {
      devs = {}; links = {}; helped = false;
      lab.devices.forEach(function (df) { devs[df.name] = newDev(df); });
      ctx.devs = devs;
      (lab.links || []).forEach(function (l) { links[l[0] + '|' + normIf(l[1])] = [l[2], normIf(l[3]) || l[3]]; links[l[2] + '|' + (normIf(l[3]) || l[3])] = [l[0], normIf(l[1])]; });
      lab.devices.forEach(function (df) { (df.preset || []).forEach(function (cmd) { var dv = devs[df.name]; exec(dv, cmd, ctx); }); devs[df.name].mode = 'user'; devs[df.name].ctx = null; });
      cur = lab.devices[0].name; shown = {};
    }
    var ctx = {
      devs: {}, peer: function (dn, ifn) { return links[dn + '|' + ifn] || null; },
      ping: function (d, ip) {
        if (!ipOk(ip)) return INV;
        for (var k in ctx.devs) { var o = ctx.devs[k]; for (var n in o.ifs) if (o.ifs[n].ip === ip && !o.ifs[n].shut) { if (k === d.name) return '!!!!!\nSuccess rate is 100 percent (5/5)'; return ctx.reach(d, o) ? '!!!!!\nSuccess rate is 100 percent (5/5)' : '.....\nSuccess rate is 0 percent (0/5)'; } }
        return '.....\nSuccess rate is 0 percent (0/5)';
      },
      reach: function (a, b) {
        for (var x in a.ifs) for (var y in b.ifs) { var i = a.ifs[x], j = b.ifs[y]; if (i.ip && j.ip && netOf(i.ip, i.mask) === netOf(j.ip, j.mask) && i.mask === j.mask && linkUp(a, x, ctx) && linkUp(b, y, ctx)) return true; }
        return false;
      }
    };
    ctx.devs = devs;
    build();
    // ctx.devs precisa apontar sempre para o objeto atual
    function sync() { ctx.devs = devs; }

    host.innerHTML = '<div class="lab"><div class="lab-top"><div class="tabs" id="ltabs" role="tablist"></div><div class="row"><button type="button" id="lhint" class="sm">Dica</button><button type="button" id="lsol" class="sm">Ver solução</button><button type="button" id="lrst" class="sm">Reiniciar</button></div></div>' +
      '<div class="term" id="lterm" tabindex="0" aria-label="Terminal do equipamento"><div class="out" id="lout" role="log" aria-live="polite"></div><div class="inl"><span id="lpr"></span><input id="lin" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Comando"></div></div>' +
      '<p class="sm muted" style="margin:.4rem 0 0">Digite <code>?</code> para ver os comandos possíveis. Abreviações funcionam (por exemplo <code>conf t</code>, <code>int g0/0</code>). Seta para cima repete o comando anterior.</p>' +
      '<div id="lmsg" class="sm" style="margin-top:.5rem" role="status"></div></div>';
    var out = host.querySelector('#lout'), inp = host.querySelector('#lin'), pr = host.querySelector('#lpr'), tabs = host.querySelector('#ltabs'), msg = host.querySelector('#lmsg'), term = host.querySelector('#lterm');
    var hist = {}, hi = 0;
    function banner() { var d = devs[cur]; if (!shown[cur]) { shown[cur] = 1; out.appendChild(line('Conectado a ' + cur + ' (simulado). Pressione Enter para começar.', 'dim')); } }
    function line(t, cls) { var e = document.createElement('div'); e.className = 'ln' + (cls ? ' ' + cls : ''); e.textContent = t; return e; }
    function drawTabs() {
      tabs.innerHTML = lab.devices.map(function (d) { return '<button type="button" role="tab" aria-selected="' + (d.name === cur) + '" class="' + (d.name === cur ? 'on' : '') + '" data-d="' + esc(d.name) + '">' + esc(d.name) + '</button>'; }).join('');
      Array.prototype.forEach.call(tabs.querySelectorAll('button'), function (b) { b.addEventListener('click', function () { cur = b.getAttribute('data-d'); out.innerHTML = ''; shown = {}; banner(); drawTabs(); drawPrompt(); inp.focus(); }); });
    }
    function drawPrompt() { pr.textContent = promptOf(devs[cur]) + ' '; }
    function status() {
      var all = true; lab.tasks.forEach(function (t, k) {
        var ok = check(t.check, devs); if (!ok) all = false; var el = document.getElementById('lt' + k); if (el) { el.classList.toggle('ok', ok); el.setAttribute('aria-label', (ok ? 'Concluída: ' : 'Pendente: ') + t.text); var bx = el.querySelector('.bx'); if (bx) bx.textContent = ok ? '✓' : ''; }
      });
      var n = lab.tasks.filter(function (t) { return check(t.check, devs); }).length, c = document.getElementById('lcount'); if (c) c.textContent = n + ' de ' + lab.tasks.length + ' tarefas';
      if (all && !state.done) { state.done = Date.now(); state.helped = helped; hooks.onDone(state); msg.innerHTML = '<b style="color:var(--ok)">Laboratório concluído.</b>' + (helped ? ' Você usou a solução; refaça sem ela para fixar.' : ''); }
    }
    function run(text) {
      var d = devs[cur]; sync();
      out.appendChild(line(promptOf(d) + ' ' + text, 'cmd'));
      var t = text.trim();
      if (/\?$/.test(t)) { out.appendChild(line(help(d, t))); }
      else if (t) {
        (hist[cur] = hist[cur] || []).push(t); hi = hist[cur].length;
        var r = exec(d, t, ctx);
        if (r === 'EXITLAB') r = d.mode === 'user' || d.mode === 'priv' ? 'Use as abas para trocar de equipamento.' : '';
        if (r) r.split('\n').forEach(function (l) { out.appendChild(line(l, /^%/.test(l) ? 'bad' : '')); });
      }
      drawPrompt(); term.scrollTop = term.scrollHeight; status();
    }
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { var v = inp.value; inp.value = ''; run(v); }
      else if (e.key === 'ArrowUp') { var h = hist[cur] || []; if (h.length) { hi = Math.max(0, hi - 1); inp.value = h[hi]; } e.preventDefault(); }
      else if (e.key === 'ArrowDown') { var h2 = hist[cur] || []; hi = Math.min(h2.length, hi + 1); inp.value = h2[hi] || ''; e.preventDefault(); }
      else if (e.key === '?') { e.preventDefault(); var v2 = inp.value + '?'; inp.value = ''; run(v2); inp.value = v2.slice(0, -1); }
      else if (e.key === 'c' && e.ctrlKey) { e.preventDefault(); var d2 = devs[cur]; if (d2.mode !== 'user' && d2.mode !== 'priv') { d2.mode = PR; d2.ctx = null; out.appendChild(line('^C')); drawPrompt(); } }
      else if (e.key === 'z' && e.ctrlKey) { e.preventDefault(); var d3 = devs[cur]; d3.mode = PR; d3.ctx = null; drawPrompt(); }
    });
    term.addEventListener('click', function () { inp.focus(); });
    host.querySelector('#lhint').addEventListener('click', function () { var hs = lab.hints || [], n = lab.tasks.findIndex(function (t) { return !check(t.check, devs); }); msg.textContent = n < 0 ? 'Todas as tarefas estão concluídas.' : (lab.tasks[n].hint || hs[0] || 'Use "?" para explorar os comandos do modo atual.'); });
    host.querySelector('#lsol').addEventListener('click', function () {
      if (!window.confirm('Ver a solução? O laboratório será marcado como concluído com ajuda.')) return; helped = true;
      var h = ''; Object.keys(lab.solution || {}).forEach(function (k) { h += '<p class="sm" style="margin:.6rem 0 .2rem"><b>' + esc(k) + '</b></p><pre><code>' + esc(lab.solution[k].join('\n')) + '</code></pre>'; }); msg.innerHTML = h;
    });
    host.querySelector('#lrst').addEventListener('click', function () { if (!window.confirm('Reiniciar o laboratório e apagar as configurações feitas?')) return; build(); sync(); out.innerHTML = ''; msg.textContent = ''; banner(); drawTabs(); drawPrompt(); status(); inp.focus(); });
    banner(); drawTabs(); drawPrompt();
    return { status: status, devs: function () { return devs; }, run: function (dn, cmds) { cur = dn; cmds.forEach(function (c) { run(c); }); }, check: function () { return lab.tasks.map(function (t) { return check(t.check, devs); }); } };
  }

  window.Labs = { mount: mount, _exec: exec, _newDev: newDev, _check: check, _normIf: normIf };
})();
