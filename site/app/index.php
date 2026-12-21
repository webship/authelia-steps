<?php
require __DIR__ . '/lib.php';
page('Home', "<p>Welcome to the app. The sign-in portal let you in with your password.</p>\n" . who_table());
