<?php
require dirname(__DIR__) . '/lib.php';
page('Reports', "<p>The reports ask for a second factor: you are here after your one-time code.</p>\n<ul class=\"reports\">\n<li>Quarterly report</li>\n<li>Yearly report</li>\n</ul>\n" . who_table());
