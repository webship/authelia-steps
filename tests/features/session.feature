Feature: Sign in to the app through the sign-in portal, and sign out
  As a person with an account
  I want the app to send me to the sign-in portal and back
  So that one sign-in opens every app behind the portal

  Scenario: A visitor is sent to the portal and back to the page asked for
    When I open the protected page "/"
    Then I should be sent to the sign-in portal
    When I sign in as "member"
    Then I should be on the protected page "/"
    And I should see "Signed in as Max Member"
    And I should be signed in as "member"
    And my session should not be remembered

  Scenario: "Remember me" keeps the session after the browser is closed
    Given I am on the sign-in portal
    When I sign in as "member" and ask to be remembered
    Then I should be signed in as "member"
    And my session should be remembered

  Scenario: A wrong password is refused
    Given I am on the sign-in portal
    When I sign in with the username "member" and the password "not-the-password"
    Then the sign-in should be refused with "Incorrect username or password"
    And I should not be signed in

  Scenario: An unknown account is refused with the same message
    Given I am on the sign-in portal
    When I sign in with the username "nobody" and the password "dD.123123ddd"
    Then the sign-in should be refused with "Incorrect username or password"
    And I should not be signed in

  Scenario: The sign-in form asks for the fields it needs
    Given I am on the sign-in portal
    When I sign in with the username "member" and the password ""
    Then the field "Password" of the sign-in form should be marked as missing
    And I should not be signed in

  Scenario: The app's sign-out link signs out of the portal
    Given I am signed in as "member"
    When I open the protected page "/"
    And I follow the sign-out link "Sign out"
    Then I should be on the protected page "/public/"
    And I should not be signed in
    And I should see "Not signed in"

  Scenario: Sign out on the portal
    Given I am on the sign-in portal
    When I sign in as "member"
    Then I should not see the sign-in form
    When I sign out
    Then I should not be signed in
    And I should see the sign-in form
