// A feature file, a scenario (file:line), a folder or a rerun file named on
// the command line of cucumber-js runs alone: `npx cucumber-js
// tests/features/friends.feature`. cucumber-js 12 adds the paths of the command
// line to the `paths` of this file instead of using them alone, so `paths` is
// left empty when the command line names any, as in webship-js.
const OPTIONS_WITH_A_VALUE = new Set([
  '-c', '--config', '-f', '--format', '--format-options', '--i18n-keywords',
  '-i', '--import', '-l', '--loader', '--language', '--name', '--order',
  '-p', '--profile', '--parallel', '--plugin', '--plugin-options',
  '-r', '--require', '--require-module', '--retry', '--retry-tag-filter',
  '--shard', '-t', '--tags', '--world-parameters',
]);

function commandLinePaths() {
  // Only when cucumber-js itself runs, not when another script reads this file.
  if (!/cucumber(-js|\.js)?$/.test(String(process.argv[1] || ''))) return [];
  const args = process.argv.slice(2);
  const paths = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (OPTIONS_WITH_A_VALUE.has(args[i])) i += 1;
    } else {
      paths.push(args[i]);
    }
  }
  return paths;
}

// The default is the local DDEV site that .github/scripts/build-ddev-site.sh
// builds (project "autheliasteps"), never a site of somebody else: the protected
// app at LAUNCH_URL, its sign-in portal at PORTAL_URL (by default the app's
// address with "auth." in front), and the project's mail catcher at MAIL_URL (by
// default the app's address on port 8026). The suite signs in with the accounts
// below, resets the password of "recovery" to the one it has, and removes the
// mails it asked for.
const launchUrl = (process.env.LAUNCH_URL || 'https://autheliasteps.ddev.site').replace(/\/+$/, '');

/**
 * An account of the users registry: the CMS_<HANDLE>_USERNAME, _PASSWORD and _OTP_SECRET variables replace its
 * values. An account signs in with its username; `name` is the name the portal and the app show; `otpSecret` is the
 * key of its one-time codes (base32, as an authenticator app holds it), for an account that has them set up.
 */
function account(handle, name, email, otpSecret) {
  const env = `CMS_${handle.toUpperCase()}`;
  return {
    username: process.env[`${env}_USERNAME`] || handle,
    password: process.env[`${env}_PASSWORD`] || 'dD.123123ddd',
    name,
    email,
    otpSecret: process.env[`${env}_OTP_SECRET`] || otpSecret || null,
  };
}

module.exports = {
  default: {
    // The step timeout is webship-js's (45 s, set when it loads): WEBSHIP_STEP_TIMEOUT=<milliseconds> changes it; a `timeout` key here is ignored.
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',          // Webship-js core step definitions (auto HTML report on exit; disable: WEBSHIP_REPORT_DISABLE=1).
      'tests/step-definitions/**/*.js',                                  // This pack (a project lists node_modules/@webship-js/authelia-steps/tests/step-definitions/**/*.js instead).
    ],
    // FEATURES=tests/features/session.feature,tests/features/cart.feature runs a subset too.
    paths: process.env.FEATURES ? process.env.FEATURES.split(',') : (commandLinePaths().length ? [] : ['tests/features/**/*.feature']),
    // CUCUMBER_TAGS=@review runs a lane. The default leaves out work in progress and the assertions that
    // must fail (tests/check-must-fail.js runs them).
    tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
    format: [
      '@cucumber/pretty-formatter',
      // REPORT_NAME=must-fail keeps the report of another run (tests/check-must-fail.js) apart.
      `json:tests/reports/${process.env.REPORT_NAME || 'cucumber_report'}.json`,
    ],
    formatOptions: {
      // Colours follow the terminal (GitHub Actions counts as one); FORCE_COLOR=1
      // or FORCE_COLOR=0 sets them. cucumber-js 12 deprecated `colorsEnabled`.
      theme: {
        'feature keyword': ['bold', 'blue'],
        'feature name': ['blue', 'underline'],
        'feature description': ['blueBright'],
        'scenario keyword': ['bold', 'magenta'],
        'scenario name': ['magenta', 'underline'],
        'step keyword': ['bold', 'green'],
        'step text': ['greenBright', 'italic'],
      },
    },
    worldParameters: {
      launchUrl,
      // Video of the browser: 'off', 'on', 'on-failure' or 'tag' (scenarios tagged @video; @no-video opts out).
      video: { mode: process.env.WEBSHIP_VIDEO || 'off', dir: './videos', size: { width: 1280, height: 720 }, filenamePattern: '{datetime}.{feature_file}.{scenario}.{status}.{ext}' },
      // JavaScript errors the page raises: 'warn' reports them, 'fail' fails the scenario, 'off' ignores them;
      // @js-fail, @js-warn and @js-off per scenario.
      // Left out, not the app's fault: the browser logs "Failed to load resource ... status of N" for a page that answers
      // with an error status (the 403 page a rule refuses, a 401 of the portal's API after a refused sign-in), and the
      // portal's own page logs "AxiosError: Request failed with status code 401" for a refused password or code.
      javascript: { mode: process.env.WEBSHIP_JS_ERROR_MODE || 'warn', levels: ['error'], ignore: 'status of (401|403|404)|AxiosError: Request failed with status code (400|401|403)', beforeScenario: false, afterScenario: true },
      // The settings of this pack, in one place; an environment variable wins over each.
      portal: {
        // The sign-in portal (PORTAL_URL) and the mail catcher (MAIL_URL); null: worked out from launchUrl.
        url: process.env.PORTAL_URL || null,
        mailUrl: process.env.MAIL_URL || null,
        // The name of the portal's session cookie (the portal's default).
        sessionCookie: process.env.PORTAL_SESSION_COOKIE || 'authelia_session',
        // A session cookie that lives longer than this many hours counts as remembered ("Remember me").
        rememberedAfter: 24,
        // How long a step waits for the page, in seconds (PORTAL_WAIT): a form, a message, an answer of the portal.
        // Keep it below webship-js's step timeout (45 s), so a failure says what the page shows.
        wait: 20,
        // How long a step waits for a mail to come to the mail catcher, in seconds (PORTAL_MAIL_WAIT).
        mailWait: 30,
      },
      // The accounts that "I am signed in as ..." uses, by handle. They are configuration, not test data: the build
      // of the site writes them (.github/scripts/build-ddev-site.sh, or the Webship Workspace's builder) and a feature
      // never creates or deletes one. administrator is in the admins group and may open the administration; user may
      // open the reports; both have one-time codes set up with the keys below. member has the password only.
      // recovery is the account whose password the reset scenarios reset (to the password it has).
      users: {
        administrator: account('administrator', 'Ada Admin', 'administrator@example.com', 'WEBSHIPADMINISTRATORONETIMECODEA'),
        user: account('user', 'Uma User', 'user@example.com', 'WEBSHIPUSERACCOUNTONETIMECODEAAA'),
        member: account('member', 'Max Member', 'member@example.com'),
        recovery: account('recovery', 'Rae Recovery', 'recovery@example.com'),
      },
      minWaitTime: {
        page: 3000,
        before_scenario: 0,
        after_scenario: 0,
        before_step: 0,
        after_step: 0,
      },
      selectors: {
        css: {},
        xpath: {},
        filesPath: './tests/selectors/',
        files: [],
        offset: 60,
        breakpoints: {
          xs:   { width: 375,  height: 667  },
          sm:   { width: 576,  height: 800  },
          md:   { width: 768,  height: 1024 },
          lg:   { width: 992,  height: 768  },
          xl:   { width: 1200, height: 900, default: true },
          xxl:  { width: 1400, height: 900  },
          xxxl: { width: 1920, height: 1080 },
        },
      },
      screenshot: {
        dir: './screenshots',
        purge: false,
        onFailed: true,
        onEveryStep: false,
        alwaysFullscreen: false,
        failedPrefix: 'failed_',
        filenamePattern: '{datetime}.{feature_file}.feature_{step_line}.{ext}',
        filenamePatternFailed: '{failed_prefix}{datetime}.{feature_file}.feature_{step_line}.{ext}',
        infoTypes: '',
      },
    },
  },
};
