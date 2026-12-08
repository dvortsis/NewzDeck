from __future__ import annotations
import hashlib, http.client, json, os, subprocess, sys, threading
from unittest.mock import Mock, patch
import newsgroups_fixture as fx
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]; APP=ROOT/'src'/'app'; STATIC=APP/'static'
def check(c,m):
    if not c: raise AssertionError(m)
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def blob(rel): return subprocess.check_output(['git','-C',str(ROOT),'rev-parse',f'HEAD:{rel}'],text=True).strip()
server=(APP/'server.py').read_text(encoding='utf-8'); automation=(APP/'automation_engine.py').read_text(encoding='utf-8'); sab=(APP/'sab_engine.py').read_text(encoding='utf-8')
app=(STATIC/'app.js').read_text(encoding='utf-8'); index=(STATIC/'index.html').read_text(encoding='utf-8'); themes=(STATIC/'themes.css').read_text(encoding='utf-8')
manifest=json.loads((APP/'build-manifest.json').read_text(encoding='utf-8')); workflow=(ROOT/'.github'/'workflows'/'publish-release-trigger.yml').read_text(encoding='utf-8')
EXPECTED={
 'server.py':'c6a77e46e4abeafe8c460944828d69efc9c49c3e33aafeb7819e04a9fc697990',
 'automation_engine.py':'ee3cf8243a593e4fd1c45f040f3a4056a7a8507e27015107401354482c782c78',
 'sab_engine.py':'1b80fe99a1dc42dce9f464095ef14b2227bc100a5c2a83d1b7059b97ae1152ef',
 'static/app.js':'3df087fa5aca176db8c84e6f3a9e962600114b1bb9e83470131365ae1d64fc94',
 'static/index.html':'018ce4260c885c0cf0360c163c5ef76ca7cbfdf5c83b4034f73c2b6255178e61',
 'static/styles.css':'ab31b3abb9de549ac90df980bdfce437a98c1c1cb5a5d0852b252ddcb670a75d',
 'static/themes.css':'2a44223d165b8e1caa8bc5a52842ce76cf396557e6af59b9ecd2aee8bf6a1721',
 'build-manifest.json':'b717797975a554d068a3527626d9207aa56ec2e6f107147abdb9ef312898d724',
 'version.txt':'84746b20a3a72f6ff85a629706e50507c1bd200907456b76dd808a2a5ca0efba',
}
historical = (APP/'version.txt').read_text().strip() == '3.7.0'
if historical:
    for rel,expected in EXPECTED.items(): check(sha(APP/rel)==expected,f'{rel} differs from reviewed v3.7.0 payload')
    check((APP/'version.txt').read_text().strip()=='3.7.0','version.txt mismatch')
    check('APP_VERSION = "3.7.0"' in server and "version='3.7.0'" in automation and 'ADAPTER_VERSION = "3.7.0"' in sab and "const UI_VERSION = '3.7.0';" in app,'application identity mismatch')
    check(manifest.get('version')=='3.7.0' and manifest.get('base_version')=='3.6.99' and manifest.get('release')=='Production Milestone & Repository Hygiene' and manifest.get('sab_version')=='5.1.2','manifest identity mismatch')

# Backup schema + scope.
for marker in ("'format':'NewzDeckBackup'","'schema':2","'kind':'complete' if include_secrets else 'configuration'","'excluded':['download_payloads','download_queue','sab_runtime','automation_runtime','caches','thumbnails','logs','diagnostics','metadata_cache']"):
    check(marker in server,'portable backup marker missing: '+marker)
check("rec.pop('password_protected','')" in server and "rec.pop('api_key_protected','')" in server,'portable backup leaks protected machine-bound secret blobs')
check("rec['password']=unprotect_secret(protected)" in server and "rec['api_key']=unprotect_secret(protected)" in server,'Complete Backup secret export path missing')
check('config_backup_complete_api' in server and '"/api/config/backup/complete"' in server,'Complete Backup POST endpoint missing')
check('data = self._body_json(25_000_000 if parsed.path == "/api/config/restore" else 2_000_000)' in server,'bounded large restore-body support missing')

# Transactional restore / safety.
for marker in ('_write_pre_restore_safety_backup','NewzDeckInternalSafetyBackup','with MEDIA_AUTOMATION.auto_run_lock:','with MEDIA_AUTOMATION.lock:','self._restore_raw_snapshot(current)','self.settings_api(settings,respond=False)','_clear_automation_config_caches'):
    check(marker in server,'transactional restore marker missing: '+marker)
check("data.get('format')=='NewzDeckConfigBackup'" in server,'legacy NewzDeckConfigBackup restore compatibility missing')
check("Unsupported NewzDeck backup schema" in server,'backup schema validation missing')
check("metadata_installation_secret_protected" in server and "metadata_access_token_protected" in server,'installation-scoped metadata identity preservation missing')
check('_restore_match_provider_secret' in server and '_restore_match_indexer_secret' in server,'secret-free restore matching missing')
check("machine_scope=True if sys.platform=='win32'" in server,'restored credentials are not re-protected for Windows service compatibility')
# Browser-side authenticated encryption; password never appears in backup API body.
for marker in ("NEWZDECK_BACKUP_PBKDF2_ITERATIONS=600000","name:'PBKDF2',hash:'SHA-256'","name:'AES-GCM',length:256","algorithm:'AES-256-GCM'","kdf:'PBKDF2-SHA-256'"):
    check(marker in app,'client encryption marker missing: '+marker)
check("backupWithPresentation" in app and "theme:savedTheme()" in app,'theme presentation backup missing')
check("applyTheme(payload.presentation.theme,{persist:true})" in app,'theme restore missing')
check(".newzdeck-backup" in index and 'Backup &amp; Restore' in index and 'Create Encrypted Complete Backup' in index,'Backup & Restore Settings UX missing')

# v3.6.96 sort and v3.6.95 themes are preserved.
check('function automationLibrarySortKey(item)' in app and r"replace(/^(?:the|an|a)\s+/i,'')" in app,'article-aware sorting regressed')
if historical:
    check(sha(STATIC/'styles.css')=='ab31b3abb9de549ac90df980bdfce437a98c1c1cb5a5d0852b252ddcb670a75d','styles.css changed')
    check(sha(STATIC/'themes.css')=='2a44223d165b8e1caa8bc5a52842ce76cf396557e6af59b9ecd2aee8bf6a1721','themes.css changed')
    check('v3.6.95 Light Theme Readability Hotfix' in themes,'light-theme baseline marker missing')
    # Defender-sensitive native/update architecture remains frozen.
    for rel,expected in {
     'src/windows/NewzDeckPicker.go':'b01efb115ab63b27278faa7c32c631305a8ffd89',
     'src/windows/NewzDeckLauncher.go':'feefee65380f4ffdca9891f7727867670bfbcadd',
     'src/windows/NewzDeckYenc.go':'38f6df7ed77bc7d3b5d8c83b1973e86fc6fa9c15',
     'release/windows/build-portable.py':'5617ee744dc8ed4e51bb1b7c68bd22cfea65eb74',
     'release/windows/NewzDeck.iss':'b7c96b5721b00d468ab9582dfaa80e7f7fa2308d',
    }.items(): check(blob(rel)==expected,f'protected native/update blob changed: {rel}')
check('python release/windows/validate-v3699-regressions.py' in workflow, 'release workflow omits backup authorization checks')
check("-ArgumentList @('--taskbar-fix')" not in workflow,'retired Picker behavior returned')

def validate_boundaries():
    server, root = fx.load_server('nd-wave1b-')
    httpd = server.ExclusiveLoopbackServer(('127.0.0.1', 0), server.AppHandler)
    worker = threading.Thread(target=httpd.serve_forever, daemon=True)
    worker.start()
    try:
        server._initialize_backup_authorization(httpd)
        token = httpd.backup_token_path.read_text()
        if os.name == 'nt':
            for service_mode in (False, True):
                process = Mock()
                process.poll.return_value = 7
                with (patch.object(server, 'SERVICE_MODE', service_mode),
                      patch.object(server, 'PICKER_HELPER_EXE', Path(sys.executable)),
                      patch.object(server, 'PICKER_REPLY_DIR', root / 'picker-test'),
                      patch.object(server.subprocess, 'Popen', return_value=process),
                      patch.object(server, '_launch_process_in_active_user_session', return_value=process),
                      patch.object(server.time, 'sleep', side_effect=AssertionError('polled after picker exit'))):
                    try:
                        server._native_folder_picker('', 'test', timeout=120)
                    except ValueError as exc:
                        check('code 7' in str(exc), 'picker exit status lost')
                    else:
                        raise AssertionError('picker exit before publication was ignored')
                    if service_mode:
                        process.close.assert_called_once()
            acl = subprocess.check_output(['icacls', str(httpd.backup_token_path)], text=True)
            check('(I)' not in acl, 'authorization file inherited access rules')
            refused = subprocess.run([sys.executable, str(APP / "server.py")], timeout=10, capture_output=True,
                                     env={**os.environ, "NEWZDECK_SERVICE": "1"})
            check(refused.returncode and b"protected all-users Python runtime" in refused.stderr,
                  "service-mode Python started outside the protected installation")
            server._verify_service_acl(server._shell_folder(0x26))
            with patch.object(server, 'SERVICE_HELPER_EXE', root / 'NewzDeckService.exe'):
                try:
                    server._service_preflight()
                except ValueError:
                    pass
                else:
                    raise AssertionError('registration accepted a desktop helper')
            try:
                server._verify_service_acl(root)
            except ValueError:
                pass
            else:
                raise AssertionError('user-owned runtime directory accepted')
        else:
            check(httpd.backup_token_path.stat().st_mode & 0o077 == 0, 'authorization file is shared')

        def request(path, data=None, headers=None):
            from contextlib import closing
            with closing(http.client.HTTPConnection('127.0.0.1', httpd.server_port, timeout=15)) as conn:
                conn.request('POST' if data is not None else 'GET', path,
                             json.dumps(data) if data is not None else None,
                             {'Content-Type': 'application/json', 'Connection': 'close', **(headers or {})})
                response = conn.getresponse()
                body = response.read()
                return response.status, json.loads(body) if path.startswith('/api/') else body

        provider = dict(id='p', host='news.invalid', port=563, ssl=True, username='Alice', name='Provider')
        indexer = dict(id='i', url='https://index.invalid/Base', name='Indexer')
        secret, key = 'wave1b-password', 'wave1b-indexer-key'
        engine = server.MEDIA_AUTOMATION
        server.save_providers([dict(provider, password_protected=server.protect_secret(secret))])
        engine.save_indexer(dict(indexer, api_key=key))
        complete = '/api/config/backup/complete'
        auth = {'X-NewzDeck-Secret-Token': token}
        status, html = request('/')
        check(status == 200 and token.encode() not in html, 'UI disclosed token')
        for headers in ({}, {'X-NewzDeck-Secret-Token': 'bad'}, dict(auth, Origin='https://other.invalid')):
            status, body = request(complete, {}, headers)
            check(status == 403 and secret not in str(body) and key not in str(body), 'backup denial failed')
        status, body = request(complete, {}, auth)
        check(status == 200 and body['providers'][0]['password'] == secret and
              body['media_automation']['indexers'][0]['api_key'] == key, 'authorized backup lost credentials')
        with patch.object(server, 'SERVICE_MODE', True):
            for headers in ({}, auth):
                status, body = request(complete, {}, headers)
                check(status == 403 and secret not in str(body) and key not in str(body), 'service exported credentials')

        with patch.object(server, 'NntpClient') as nntp:
            nntp.return_value.__enter__.return_value.capabilities = []
            for change in (dict(host='other.invalid'), dict(port=119), dict(ssl=False), dict(username='alice')):
                for route in ('save', 'test'):
                    status, body = request('/api/providers/'+route, {**provider, **change, 'verify_credentials': True})
                    check(status == 400 and 'Re-enter' in str(body), f'{route} accepted {change}: {body}')
            nntp.assert_not_called()
            status, body = request('/api/providers/save', dict(provider, host='NEWS.invalid.', connections=4, priority=5,
                                                               verify_credentials=True))
            check(status == 200 and nntp.call_args.args[4] == secret, 'benign edit lost password')
            status, body = request('/api/providers/test', dict(provider, host='other.invalid', password='fresh'))
            check(status == 200 and nntp.call_args.args[4] == 'fresh', 'explicit replacement password failed')

        with patch.object(engine._get(), '_http_bytes_deadline', return_value=b'<caps/>') as network:
            for url in ('http://index.invalid/Base', 'https://other.invalid/Base',
                        'https://index.invalid:444/Base', 'https://index.invalid/base'):
                for route in ('save', 'test'):
                    status, body = request('/api/automation/indexer/'+route, dict(indexer, url=url))
                    check(status == 400 and 'Re-enter' in str(body), f'{route} accepted {url}: {body}')
            network.assert_not_called()
            for route in ('save', 'test'):
                status, body = request('/api/automation/indexer/'+route, dict(indexer, url='https://INDEX.invalid.:443/Base/'))
                check(status == 200, f'canonical URL rejected: {body}')
            check(key in network.call_args.args[0], 'benign edit lost API key')
            status, body = request('/api/automation/indexer/test', dict(indexer, url='https://other.invalid', api_key='fresh'))
            check(status == 200 and 'apikey=fresh' in network.call_args.args[0], 'replacement indexer key failed')

        status, backup = request('/api/config/backup')
        check(status == 200 and secret not in str(backup) and key not in str(backup), 'configuration export leaked secrets')
        for change in ({}, {'host': 'other.invalid'}, {'port': 119}, {'ssl': False}, {'username': 'alice'}):
            # Restore each case against the same credential-bearing local records.
            server.save_providers([dict(provider, password_protected=server.protect_secret(secret))])
            engine.save_indexer(dict(indexer, api_key=key))
            backup['providers'][0].update(provider)
            changed = bool(change)
            if changed:
                backup['providers'][0].update(change)
                backup['media_automation']['indexers'][0]['url'] = 'https://other.invalid/Base'
            status, body = request('/api/config/restore', backup)
            check(status == 200, f'restore failed: {body}')
            _, after = request(complete, {}, auth)
            check(after['providers'][0].get('password', '') == ('' if changed else secret), 'restore password mismatch')
            check(after['media_automation']['indexers'][0].get('api_key', '') == ('' if changed else key), 'restore key mismatch')
        old_paths = {k: str(root) for k in ('download_folder', 'watch_folder')}
        missing_paths = {k: str(root/'missing') for k in old_paths}
        paths, warnings = server.AppHandler._sanitize_restore_paths(
            object.__new__(server.AppHandler), missing_paths, old_paths)
        check(paths == old_paths and len(warnings) == 2, 'restore lost local folder fallbacks')
        print('PASS: HTTP backup authorization, endpoint-bound edit/test, and secret-free restore')
    finally:
        httpd.shutdown()
        worker.join()
        httpd.server_close()
        import shutil
        shutil.rmtree(root, ignore_errors=True)


validate_boundaries()
