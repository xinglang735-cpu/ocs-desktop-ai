/**
 * 清理一键部署 profile 中的个人数据，只保留：
 * - ScriptCat 扩展的本地存储（OCS 脚本、配置、userScripts 状态）
 * - 精简后的 Preferences / Secure Preferences
 * 删除账号、邮箱、Cookie、历史、缓存、会话、自动填充、同步数据等。
 */
const fs = require('fs');
const path = require('path');

const profile = process.argv[2];
if (!profile) {
  console.error('usage: node sanitize-oneclick-profile.js <profile-dir> [keep-localstate,keep-prefs,keep-secure]');
  process.exit(1);
}
const options = new Set((process.argv[3] || '').split(',').filter(Boolean));
const defaultDir = path.join(profile, 'Default');

function rm(target) {
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
}

// 顶层只保留浏览器启动所需的最小目录；个人数据和缓存一律删除
const keepTop = new Set(['Default', 'FirstLaunchAfterInstallation', 'Last Browser', 'Last Version', 'Local State']);
if (options.has('delete-localstate')) keepTop.delete('Local State');
for (const entry of fs.readdirSync(profile, { withFileTypes: true })) {
  if (!keepTop.has(entry.name)) rm(path.join(profile, entry.name));
}

// Default 下只保留扩展运行所需的数据
const keepDefault = new Set([
  'Preferences',
  'Secure Preferences',
  'Local Extension Settings',
  'IndexedDB',
  'Extension State',
  'Extension Scripts',
  'Extension Rules',
  'DNR Extension Rules'
]);
for (const entry of fs.readdirSync(defaultDir, { withFileTypes: true })) {
  if (!keepDefault.has(entry.name)) rm(path.join(defaultDir, entry.name));
}

// 清理 IndexedDB 中非 ScriptCat 扩展的数据
const idb = path.join(defaultDir, 'IndexedDB');
if (fs.existsSync(idb)) {
  for (const entry of fs.readdirSync(idb)) {
    if (!entry.startsWith('chrome-extension_')) rm(path.join(idb, entry));
  }
}
const les = path.join(defaultDir, 'Local Extension Settings');
if (fs.existsSync(les)) {
  for (const entry of fs.readdirSync(les)) {
    if (!/^[a-p]{32}$/.test(entry)) rm(path.join(les, entry));
  }
}

// Preferences：删除账号、同步、会话、历史、跟踪等个人/可选字段
const prefPath = path.join(defaultDir, 'Preferences');
if (!options.has('keep-prefs')) {
const pref = JSON.parse(fs.readFileSync(prefPath, 'utf8'));
const removePrefKeys = [
  'aadc_info',
  'account_info',
  'account_tracker_service_last_update',
  'apps',
  'arbitration_last_notification_shown',
  'autocomplete',
  'autofill',
  'bookmark',
  'commerce_daily_metrics_last_update_time',
  'continuous_migration',
  'countryid_at_install',
  'custom_links',
  'dual_engine',
  'edge',
  'edge_pinning_campaign',
  'edge_rewards',
  'edge_split_top_sites',
  'edge_triggering',
  'edge_vpn',
  'enterprise_profile_guid',
  'family_safety',
  'fsd',
  'gaia_cookie',
  'google',
  'import_items_failure_state',
  'in_product_help',
  'media',
  'media_router',
  'muid',
  'ntp',
  'omnibox',
  'optimization_guide',
  'personalization_data_consent',
  'pinned_sites',
  'privacy_sandbox',
  'profile',
  'profile_network_context_service',
  'profiles',
  'reset_prepopulated_engines',
  'safebrowsing',
  'safety_hub',
  'saved_tab_groups',
  'sessions',
  'shopping',
  'signin',
  'spawn_ntp',
  'sync',
  'tab_groups',
  'toolbar_declutter',
  'typosquatting',
  'user_experience_metrics',
  'visual_search',
  'web_apps'
];
for (const key of removePrefKeys) delete pref[key];
pref.session = Object.assign({}, pref.session || {}, { restore_on_startup: 5, startup_urls: [] });
fs.writeFileSync(prefPath, JSON.stringify(pref));
}

// Secure Preferences：只删除账号字段（及其对应 MAC），保留扩展设置和 user_scripts_enabled
const securePath = path.join(defaultDir, 'Secure Preferences');
if (!options.has('keep-secure')) {
const secure = JSON.parse(fs.readFileSync(securePath, 'utf8'));
delete secure.edge;
delete secure.google;
if (secure.protection && secure.protection.macs) {
  delete secure.protection.macs.edge;
  delete secure.protection.macs.google;
}
fs.writeFileSync(securePath, JSON.stringify(secure));
}

// Local State：保留 profile 结构（删除整个文件会让 Edge 重置 userScripts 许可），但清空账号信息
const localStatePath = path.join(profile, 'Local State');
if (fs.existsSync(localStatePath)) {
  const ls = JSON.parse(fs.readFileSync(localStatePath, 'utf8'));
  delete ls.signin;
  delete ls.user_experience_metrics;
  delete ls.identity_combined_status;
  if (ls.profile) {
    delete ls.profile.edge_preference_files_seen;
    delete ls.profile.metrics;
    delete ls.profile.profile_counts_reported;
    const infoCache = ls.profile.info_cache || {};
    for (const key of Object.keys(infoCache)) {
      if (key !== 'Default') delete infoCache[key];
    }
    for (const info of Object.values(infoCache)) {
      for (const field of [
        'user_name',
        'gaia_name',
        'gaia_id',
        'edge_account_first_name',
        'edge_account_last_name',
        'edge_account_cid',
        'edge_account_oid',
        'edge_account_tenant_id',
        'edge_account_environment_string',
        'edge_account_phone_number',
        'edge_account_puid',
        'edge_account_location',
        'edge_account_binary_login_hint',
        'edge_previously_signin_user_name',
        'gaia_picture_file_name',
        'last_downloaded_gaia_picture_url_with_size'
      ]) {
        info[field] = '';
      }
      info.name = 'OCS AI 答题';
      info.edge_account_environment = 0;
      info.edge_account_type = 0;
      info.edge_account_sovereignty = 0;
      info.edge_account_age_group = 0;
      info.edge_was_previously_signin = false;
      info.is_consented_primary_account = false;
      info.is_using_default_name = false;
      info.is_using_default_avatar = true;
      info.use_gaia_picture = false;
      info.edge_signed_in_default_name = 0;
      info.sign_in_source = 0;
      info.edge_account_is_test_on_premises = false;
      info.edge_force_signout_restore_info = {};
      info.edge_force_signout_state = 0;
    }
  }
  if (ls.profiles) {
    delete ls.profiles.edge_implicitly_signed_in;
    delete ls.profiles.edge;
    delete ls.profiles.edge_sso_info;
    delete ls.profiles.signin_last_seen_version;
    delete ls.profiles.signin_last_updated_time;
    delete ls.profiles.collect_potential_implicit_signin_data_started;
  }
  fs.writeFileSync(localStatePath, JSON.stringify(ls));
}

console.log('sanitized profile:', profile);
