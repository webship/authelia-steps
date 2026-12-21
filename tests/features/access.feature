Feature: The pages of the app behind the sign-in portal
  As the owner of an app
  I want the portal's rules to decide who opens which page
  So that a visitor, an account and an administrator each see what they may

  Scenario: A visitor opens the public page and is sent to the portal for the others
    Then the page "/public/" should be open to every visitor
    And the page "/app.css" should be open to every visitor
    And the page "/" should send visitors to the sign-in portal
    And the page "/secure/" should send visitors to the sign-in portal
    And the page "/admin/" should send visitors to the sign-in portal
    When I open the protected page "/public/"
    Then I should be on the protected page "/public/"
    And I should see "Every visitor may open this page"

  Scenario: An account with the password only
    Given I am signed in as "member"
    Then the page "/" should be open to me
    And the page "/public/" should be open to me
    And the page "/secure/" should ask me for a second factor
    And the page "/admin/" should be refused to me
    When I open the protected page "/"
    Then I should see "member@example.com"

  Scenario: The protected app shows who is signed in
    Given I am signed in as "user" with a one-time code
    When I open the protected page "/secure/"
    Then I should be on the protected page "/secure/"
    And I should see "Uma User"
    And I should see "user@example.com"
