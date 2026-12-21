@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not, at its last step. tests/check-must-fail.js runs them and checks that
  each one fails with the message of its description and a hint, so that a step that would pass anywhere is caught.
  They only read the site: no account is changed and no mail is sent.

  Scenario: A wrong password is not refused with another message
    Fails with: The portal shows no message "Your account is locked".
    Given I am on the sign-in portal
    When I sign in with the username "member" and the password "Not.The.Password1"
    Then the sign-in should be refused with "Your account is locked"

  Scenario: An account is not another
    Fails with: The portal knows "member" as signed in, not "user" (user).
    Given I am signed in as "member"
    Then I should be signed in as "user"

  Scenario: The password alone is not two factors
    Fails with: "member" is signed in with the password only, not with two factors.
    Given I am signed in as "member"
    Then I should be signed in as "member" with two factors

  Scenario: A signed-in account is not a visitor
    Fails with: The portal still knows "member" as signed in.
    Given I am signed in as "member"
    Then I should not be signed in

  Scenario: A visitor is not signed in
    Fails with: Nobody is signed in to the portal.
    Given I am on the sign-in portal
    Then I should be signed in

  Scenario: The portal does not greet another name
    Fails with: The portal does not greet "Ada Admin".
    Given I am on the sign-in portal
    When I sign in as "user"
    Then the portal should greet "Ada Admin"

  Scenario: An account outside the admins group is not let into the administration
    Fails with: The page /admin/ answered 403, not 200 (open).
    Given I am signed in as "user" with a one-time code
    Then the page "/admin/" should be open to me

  Scenario: A page for every visitor does not send visitors to the portal
    Fails with: The page /public/ answered 200 to a new visitor, not a redirect to the sign-in portal
    Given I am on the sign-in portal
    Then the page "/public/" should send visitors to the sign-in portal

  Scenario: A protected page is not open to every visitor
    Fails with: The page / answered 302
    Given I am on the sign-in portal
    Then the page "/" should be open to every visitor

  Scenario: An account without a one-time code is not asked for one
    Fails with: The portal does not ask for a one-time code.
    Given I am on the sign-in portal
    When I open the protected page "/secure/"
    And I sign in as "member"
    Then I should be asked for a one-time code

  Scenario: A session without "Remember me" is not remembered
    Fails with: the session is not remembered.
    Given I am on the sign-in portal
    When I sign in as "member"
    Then my session should be remembered

  Scenario: The browser on the app is not on the portal
    Fails with: The browser is not on the sign-in portal
    Given I am signed in as "member"
    When I open the protected page "/"
    Then I should be sent to the sign-in portal
