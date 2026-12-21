Feature: Two-factor sign-in with a one-time code
  As a person with an authenticator app
  I want the portal to ask for my one-time code on the pages that need it
  So that those pages are safe even when my password is known

  Scenario: A page that needs a second factor asks for the one-time code
    When I open the protected page "/secure/"
    Then I should be sent to the sign-in portal
    When I sign in as "user"
    Then I should be asked for a one-time code
    And the portal should greet "Uma User"
    When I enter the one-time code of "user"
    Then I should be on the protected page "/secure/"
    And I should see "Quarterly report"
    And I should be signed in as "user" with two factors

  Scenario: A wrong one-time code is refused
    When I open the protected page "/secure/"
    And I sign in as "user"
    And I enter the one-time code "000000"
    Then the one-time code should be refused with "The One-Time Password might be wrong"
    And I should be signed in as "user"

  Scenario: The password alone opens the pages that need one factor
    Given I am signed in as "user"
    Then the page "/" should be open to me
    And the page "/secure/" should ask me for a second factor

  Scenario: An account without a one-time code is asked to register a device
    Given I am signed in as "member"
    When I open the protected page "/secure/"
    Then I should be asked to register a device for the second factor
    When I switch user
    Then I should see the sign-in form
    And I should not be signed in

  Scenario: The administration is open to the admins group only
    Given I am signed in as "administrator" with a one-time code
    Then the page "/admin/" should be open to me
    And the page "/secure/" should be open to me
    When I open the protected page "/admin/"
    Then I should see "Administration"
    And I should see "admins"

  # The refusal page answers 403: the browser logs it as an error of the page, which is the point here.
  @js-off
  Scenario: The administration is refused to an account outside the admins group
    Given I am signed in as "user" with a one-time code
    Then the page "/secure/" should be open to me
    And the page "/admin/" should be refused to me
    When I open the protected page "/admin/"
    Then I should see "Access denied"
