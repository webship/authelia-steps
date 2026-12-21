<?php
require dirname(__DIR__) . '/lib.php';
page('Administration', "<p>Only the admins group may open the administration, with a second factor.</p>\n" . who_table());
