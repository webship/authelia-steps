<?php
// The pages of the protected app share this layout. The app knows nothing of passwords: the sign-in portal checks
// every request first (nginx auth_request) and passes who is signed in as the REMOTE_USER_* parameters.

function portal_user(): array {
  return [
    'username' => (string) ($_SERVER['REMOTE_USER_NAME'] ?? ''),
    'name' => (string) ($_SERVER['REMOTE_USER_DISPLAY_NAME'] ?? ''),
    'email' => (string) ($_SERVER['REMOTE_USER_EMAIL'] ?? ''),
    'groups' => array_values(array_filter(array_map('trim', explode(',', (string) ($_SERVER['REMOTE_USER_GROUPS'] ?? ''))))),
  ];
}

function e(string $text): string {
  return htmlspecialchars($text, ENT_QUOTES, 'UTF-8');
}

function page(string $title, string $body): void {
  $user = portal_user();
  $portal = (string) ($_SERVER['PORTAL_URL'] ?? '');
  $app = 'https://' . ($_SERVER['HTTP_HOST'] ?? '');
  $nav = [
    '/' => 'Home',
    '/secure/' => 'Reports',
    '/admin/' => 'Administration',
    '/public/' => 'Public page',
  ];
  header('Content-Type: text/html; charset=utf-8');
  header('Cache-Control: no-store');
  echo "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n";
  echo '<title>' . e($title) . " | Webship test app</title>\n<link rel=\"stylesheet\" href=\"/app.css\">\n</head>\n<body>\n";
  echo "<header>\n<p class=\"brand\">Webship test app</p>\n<nav aria-label=\"Main\"><ul>\n";
  foreach ($nav as $href => $label) {
    echo '<li><a href="' . e($href) . '">' . e($label) . "</a></li>\n";
  }
  echo "</ul></nav>\n";
  if ($user['username'] !== '') {
    echo '<p class="account" data-user="' . e($user['username']) . '">Signed in as <strong>' . e($user['name'] ?: $user['username']) . '</strong> '
      . '<a href="' . e($portal . '/logout?rd=' . rawurlencode($app . '/public/')) . '">Sign out</a></p>' . "\n";
  }
  else {
    echo '<p class="account">Not signed in <a href="' . e($portal . '/?rd=' . rawurlencode($app . '/')) . '">Sign in</a></p>' . "\n";
  }
  echo "</header>\n<main>\n<h1>" . e($title) . "</h1>\n" . $body . "</main>\n</body>\n</html>\n";
}

function who_table(): string {
  $user = portal_user();
  $rows = [
    'Username' => $user['username'],
    'Name' => $user['name'],
    'Email' => $user['email'],
    'Groups' => implode(', ', $user['groups']),
  ];
  $html = "<table class=\"who\">\n<caption>Your account</caption>\n";
  foreach ($rows as $label => $value) {
    $html .= '<tr><th scope="row">' . e($label) . '</th><td>' . e($value) . "</td></tr>\n";
  }
  return $html . "</table>\n";
}
